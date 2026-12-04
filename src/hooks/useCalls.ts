import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { acquireMedia, createPeerConnection, describeMediaError, waitForIceGathering, flipCamera as flipCameraTracks, acquireScreenShare } from '../lib/webrtc'
import type { CallMode, CallRecord, Profile } from '../types'

const RING_TIMEOUT_MS = 30_000

export type CallState = 'incoming' | 'connecting' | 'ringing' | 'active' | 'failed' | 'ended'

export type CallOutcome = 'ended' | 'rejected' | 'missed'

export interface CallSummary {
  mode: CallMode
  outcome: CallOutcome
  durationSeconds: number
  peer: Profile | null
}

export interface ActiveCall {
  mode: CallMode
  state: CallState
  peer: Profile | null
  label: string
  error: string | null
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  reconnecting: boolean
  screenSharing: boolean
}

export interface CallParticipant {
  userId: string
  displayName: string
  avatarUrl: string | null
  state: 'ringing' | 'answered' | 'declined' | 'missed'
}

export interface CallSession {
  callId: string | null
  direction: 'outgoing' | 'incoming'
  mode: CallMode
  offer: RTCSessionDescriptionInit | null
  pc: RTCPeerConnection | null
  localStream: MediaStream | null
  sender: RTCRtpSender | null
  ringTimer: ReturnType<typeof setTimeout> | null
  activeStartTime: number | null
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach(track => track.stop())
}

async function closeCallRecord(callId: string, status: 'ended' | 'rejected' | 'missed') {
  const { error } = await supabase
    .from('calls')
    .update({ status, ended_at: new Date().toISOString() })
    .eq('id', callId)
    .in('status', ['ringing', 'accepted'])
  if (error) console.error('Error updating call:', error)
}

async function insertCallMessage(conversationId: string, mode: CallMode, outcome: CallOutcome, durationSeconds: number) {
  const content = JSON.stringify({ mode, outcome, durationSeconds })
  const { error } = await supabase
    .from('messages')
    .insert({ conversation_id: conversationId, type: 'call', content })
  if (error) console.error('Error inserting call message:', error)
}

export function useCalls(userId: string | undefined) {
  const [call, setCall] = useState<ActiveCall | null>(null)
  const [summary, setSummary] = useState<CallSummary | null>(null)
  const [participants, setParticipants] = useState<CallParticipant[]>([])
  const sessionRef = useRef<CallSession | null>(null)
  const conversationIdRef = useRef<string | null>(null)
  const callIdRef = useRef<string | null>(null)

  const isCurrent = (session: CallSession) => sessionRef.current === session

  const updateCall = useCallback((patch: Partial<ActiveCall>) => {
    setCall(prev => (prev ? { ...prev, ...patch } : prev))
  }, [])

  const teardown = useCallback(() => {
    const session = sessionRef.current
    sessionRef.current = null
    conversationIdRef.current = null
    callIdRef.current = null
    setParticipants([])
    if (session?.ringTimer) clearTimeout(session.ringTimer)
    session?.pc?.close()
    stopStream(session?.localStream ?? null)
    setCall(null)
  }, [])

  const setParticipantState = useCallback(async (state: CallParticipant['state']) => {
    const callId = callIdRef.current
    if (!userId || !callId) return
    const { error } = await supabase
      .from('call_participants')
      .upsert({ call_id: callId, user_id: userId, state, updated_at: new Date().toISOString() })
    if (error) console.error('Error updating participant state:', error)
  }, [userId])

  const loadParticipants = useCallback(async (callId: string) => {
    const { data } = await supabase
      .from('call_participants')
      .select('user_id, state')
      .eq('call_id', callId)
    if (!data) return

    const userIds = data.map(p => p.user_id)
    const { data: profileRows } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_url')
      .in('id', userIds)
    const profileMap = new Map((profileRows || []).map(p => [p.id, p]))

    setParticipants(data
      .filter(p => p.user_id !== userId)
      .map(p => {
        const profile = profileMap.get(p.user_id)
        return {
          userId: p.user_id,
          displayName: profile?.display_name || 'Unknown',
          avatarUrl: profile?.avatar_url ?? null,
          state: p.state as CallParticipant['state'],
        }
      }))
  }, [userId])

  const finishCall = useCallback(async (status: CallOutcome) => {
    const session = sessionRef.current
    const callId = session?.callId ?? null
    const convId = conversationIdRef.current
    const mode = session?.mode ?? 'voice'
    const peer = call?.peer ?? null

    const durationSeconds = session?.activeStartTime
      ? Math.max(0, Math.round((Date.now() - session.activeStartTime) / 1000))
      : 0

    teardown()
    if (callId) await closeCallRecord(callId, status)

    if (convId) await insertCallMessage(convId, mode, status, durationSeconds)

    if (status === 'ended' && durationSeconds > 0) {
      setSummary({ mode, outcome: status, durationSeconds, peer })
    } else if (status === 'missed' || status === 'rejected') {
      setSummary({ mode, outcome: status, durationSeconds: 0, peer })
    }
  }, [teardown, call?.peer])

  const attachPeer = useCallback((pc: RTCPeerConnection, session: CallSession) => {
    pc.ontrack = (event) => {
      const [stream] = event.streams
      if (stream && isCurrent(session)) updateCall({ remoteStream: stream })
    }
    pc.onconnectionstatechange = () => {
      if (!isCurrent(session)) return
      if (pc.connectionState === 'connected') {
        if (session.activeStartTime === null) session.activeStartTime = Date.now()
        updateCall({ state: 'active', reconnecting: false })
      }
      if (pc.connectionState === 'disconnected') updateCall({ reconnecting: true })
      if (pc.connectionState === 'failed') {
        updateCall({ state: 'failed', error: 'The connection could not be established. Check your network and try again.' })
      }
    }
  }, [updateCall])

  const startCall = useCallback(async (conversationId: string, peer: Profile | null, mode: CallMode, label: string) => {
    if (!userId || sessionRef.current) return
    const session: CallSession = { callId: null, direction: 'outgoing', mode, offer: null, pc: null, localStream: null, sender: null, ringTimer: null, activeStartTime: null }
    sessionRef.current = session
    conversationIdRef.current = conversationId
    setSummary(null)
    setCall({ mode, state: 'connecting', peer, label, error: null, localStream: null, remoteStream: null, reconnecting: false, screenSharing: false })

    try {
      const localStream = await acquireMedia(mode)
      if (!isCurrent(session)) {
        stopStream(localStream)
        return
      }
      session.localStream = localStream
      updateCall({ localStream })

      const pc = createPeerConnection()
      session.pc = pc
      attachPeer(pc, session)
      localStream.getTracks().forEach(track => { pc.addTrack(track, localStream) })
      await pc.setLocalDescription(await pc.createOffer())
      await waitForIceGathering(pc)
      const offer = pc.localDescription?.toJSON()
      if (!offer) throw new Error('Could not prepare the call')

      const { data, error } = await supabase
        .from('calls')
        .insert({ conversation_id: conversationId, caller_id: userId, callee_id: peer?.id ?? null, mode, offer })
        .select('id')
        .single()
      if (error || !data) {
        console.error('Error creating call:', error)
        throw new Error('Could not place the call. Please try again.')
      }
      if (!isCurrent(session)) {
        void closeCallRecord(data.id, 'ended')
        return
      }
      session.callId = data.id
      callIdRef.current = data.id
      updateCall({ state: 'ringing' })
      session.ringTimer = setTimeout(() => { void finishCall('missed') }, RING_TIMEOUT_MS)
    } catch (e) {
      console.error('Error starting call:', e)
      if (isCurrent(session)) updateCall({ state: 'failed', error: describeMediaError(e) })
    }
  }, [userId, attachPeer, updateCall, finishCall])

  const handleIncomingCall = useCallback((record: CallRecord) => {
    if (sessionRef.current) {
      void closeCallRecord(record.id, 'rejected')
      return
    }
    const session: CallSession = {
      callId: record.id,
      direction: 'incoming',
      mode: record.mode,
      offer: record.offer,
      pc: null,
      localStream: null,
      sender: null,
      ringTimer: null,
      activeStartTime: null,
    }
    sessionRef.current = session
    conversationIdRef.current = record.conversation_id
    callIdRef.current = record.id
    session.ringTimer = setTimeout(() => { void finishCall('missed') }, RING_TIMEOUT_MS)
    setSummary(null)
    void setParticipantState('ringing')
    setCall({ mode: record.mode, state: 'incoming', peer: null, label: '', error: null, localStream: null, remoteStream: null, reconnecting: false, screenSharing: false })

    void supabase
      .from('profiles')
      .select('*')
      .eq('id', record.caller_id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error('Error loading caller:', error)
        if (isCurrent(session)) updateCall({ peer: (data as Profile | null) ?? null, label: (data as Profile | null)?.display_name || 'Unknown' })
      })
  }, [finishCall, updateCall])

  const acceptCall = useCallback(async () => {
    const session = sessionRef.current
    if (!session || session.direction !== 'incoming' || !session.callId || !session.offer) return
    if (session.ringTimer) clearTimeout(session.ringTimer)
    session.ringTimer = null
    const callId = session.callId
    updateCall({ state: 'connecting' })
    void setParticipantState('answered')

    try {
      const localStream = await acquireMedia(session.mode)
      if (!isCurrent(session)) {
        stopStream(localStream)
        return
      }
      session.localStream = localStream
      updateCall({ localStream })

      const pc = createPeerConnection()
      session.pc = pc
      attachPeer(pc, session)
      localStream.getTracks().forEach(track => { pc.addTrack(track, localStream) })
      await pc.setRemoteDescription(session.offer)
      await pc.setLocalDescription(await pc.createAnswer())
      await waitForIceGathering(pc)
      const answer = pc.localDescription?.toJSON()
      if (!answer) throw new Error('Could not prepare the answer')

      const { data, error } = await supabase
        .from('calls')
        .update({ status: 'accepted', answer, answered_at: new Date().toISOString() })
        .eq('id', callId)
        .eq('status', 'ringing')
        .select('id')
      if (!isCurrent(session)) return
      if (error) throw error
      if (!data || data.length === 0) teardown()
    } catch (e) {
      console.error('Error accepting call:', e)
      if (isCurrent(session)) updateCall({ state: 'failed', error: describeMediaError(e) })
    }
  }, [attachPeer, teardown, updateCall])

  const handleCallUpdate = useCallback((record: CallRecord) => {
    const session = sessionRef.current
    if (!session || session.callId !== record.id) return

    if (record.status === 'accepted') {
      // Group call: another member answered before us, so stop ringing
      if (session.direction === 'incoming' && !session.pc) {
        teardown()
        return
      }
      const pc = session.pc
      if (session.direction === 'outgoing' && pc && record.answer && !pc.currentRemoteDescription) {
        if (session.ringTimer) clearTimeout(session.ringTimer)
        session.ringTimer = null
        updateCall({ state: 'connecting' })
        pc.setRemoteDescription(record.answer).catch(e => {
          console.error('Error applying answer:', e)
          if (isCurrent(session)) updateCall({ state: 'failed', error: 'The call could not be connected.' })
        })
      }
      return
    }
    if (record.status === 'ringing') return
    teardown()
  }, [teardown, updateCall])

  const rejectCall = useCallback(() => {
    void setParticipantState('declined')
    void finishCall('rejected')
  }, [setParticipantState, finishCall])
  const endCall = useCallback(() => { void finishCall('ended') }, [finishCall])

  const dismissSummary = useCallback(() => setSummary(null), [])

  const flipCamera = useCallback(async () => {
    const session = sessionRef.current
    if (!session?.localStream) return
    await flipCameraTracks(session.localStream)
    updateCall({ localStream: session.localStream })
  }, [updateCall])

  const toggleScreenShare = useCallback(async () => {
    const session = sessionRef.current
    if (!session?.pc || !session.localStream) return

    if (call?.screenSharing) {
      const sender = session.sender
      if (sender && session.localStream) {
        const videoTrack = session.localStream.getVideoTracks()[0]
        if (videoTrack) await sender.replaceTrack(videoTrack).catch(() => {})
      }
      session.sender = null
      updateCall({ screenSharing: false })
      return
    }

    try {
      const screenStream = await acquireScreenShare()
      if (!screenStream || !isCurrent(session)) return
      const screenTrack = screenStream.getVideoTracks()[0]
      const sender = session.pc.getSenders().find(s => s.track?.kind === 'video')
      if (!sender) return
      await sender.replaceTrack(screenTrack)
      session.sender = sender
      screenTrack.onended = () => {
        if (!isCurrent(session)) return
        const originalTrack = session.localStream?.getVideoTracks()[0]
        if (originalTrack) sender.replaceTrack(originalTrack).catch(() => {})
        session.sender = null
        updateCall({ screenSharing: false })
      }
      updateCall({ screenSharing: true })
    } catch (e) {
      console.error('Error starting screen share:', e)
    }
  }, [call?.screenSharing, updateCall])

  useEffect(() => {
    if (!userId) return
    const callId = callIdRef.current
    const channel = supabase
      .channel(`call-participants-${userId}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'call_participants' },
        () => { if (callIdRef.current) void loadParticipants(callIdRef.current) }
      )
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'calls' },
        (payload) => {
          const record = payload.new as CallRecord
          if (record.caller_id === userId) return
          // Direct calls ring only the named callee; group calls (no callee) ring everyone
          if (record.callee_id && record.callee_id !== userId) return
          handleIncomingCall(record)
        }
      )
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'calls' },
        (payload) => handleCallUpdate(payload.new as CallRecord)
      )
      .subscribe()

    if (callId) void loadParticipants(callId)
    return () => { void supabase.removeChannel(channel) }
  }, [userId, handleIncomingCall, handleCallUpdate, loadParticipants])

  return { call, summary, participants, startCall, acceptCall, rejectCall, endCall, flipCamera, toggleScreenShare, dismissSummary }
}
