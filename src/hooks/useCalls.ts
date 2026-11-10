import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { acquireMedia, createPeerConnection, describeMediaError, waitForIceGathering } from '../lib/webrtc'
import type { CallMode, CallRecord, Profile } from '../types'

const RING_TIMEOUT_MS = 30_000

export type CallState = 'incoming' | 'connecting' | 'ringing' | 'active' | 'failed'

export interface ActiveCall {
  mode: CallMode
  state: CallState
  peer: Profile | null
  error: string | null
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  reconnecting: boolean
}

interface CallSession {
  callId: string | null
  direction: 'outgoing' | 'incoming'
  mode: CallMode
  offer: RTCSessionDescriptionInit | null
  pc: RTCPeerConnection | null
  localStream: MediaStream | null
  ringTimer: ReturnType<typeof setTimeout> | null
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

export function useCalls(userId: string | undefined) {
  const [call, setCall] = useState<ActiveCall | null>(null)
  const sessionRef = useRef<CallSession | null>(null)

  const isCurrent = (session: CallSession) => sessionRef.current === session

  const updateCall = useCallback((patch: Partial<ActiveCall>) => {
    setCall(prev => (prev ? { ...prev, ...patch } : prev))
  }, [])

  const teardown = useCallback(() => {
    const session = sessionRef.current
    sessionRef.current = null
    if (session?.ringTimer) clearTimeout(session.ringTimer)
    session?.pc?.close()
    stopStream(session?.localStream ?? null)
    setCall(null)
  }, [])

  const finishCall = useCallback(async (status: 'ended' | 'rejected' | 'missed') => {
    const callId = sessionRef.current?.callId ?? null
    teardown()
    if (callId) await closeCallRecord(callId, status)
  }, [teardown])

  const attachPeer = useCallback((pc: RTCPeerConnection, session: CallSession) => {
    pc.ontrack = (event) => {
      const [stream] = event.streams
      if (stream && isCurrent(session)) updateCall({ remoteStream: stream })
    }
    pc.onconnectionstatechange = () => {
      if (!isCurrent(session)) return
      if (pc.connectionState === 'connected') updateCall({ state: 'active', reconnecting: false })
      if (pc.connectionState === 'disconnected') updateCall({ reconnecting: true })
      if (pc.connectionState === 'failed') {
        updateCall({ state: 'failed', error: 'The connection could not be established. Check your network and try again.' })
      }
    }
  }, [updateCall])

  const startCall = useCallback(async (conversationId: string, peer: Profile, mode: CallMode) => {
    if (!userId || sessionRef.current) return
    const session: CallSession = { callId: null, direction: 'outgoing', mode, offer: null, pc: null, localStream: null, ringTimer: null }
    sessionRef.current = session
    setCall({ mode, state: 'connecting', peer, error: null, localStream: null, remoteStream: null, reconnecting: false })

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
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream))
      await pc.setLocalDescription(await pc.createOffer())
      await waitForIceGathering(pc)
      const offer = pc.localDescription?.toJSON()
      if (!offer) throw new Error('Could not prepare the call')

      const { data, error } = await supabase
        .from('calls')
        .insert({ conversation_id: conversationId, caller_id: userId, callee_id: peer.id, mode, offer })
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
      ringTimer: null,
    }
    sessionRef.current = session
    session.ringTimer = setTimeout(() => { void finishCall('missed') }, RING_TIMEOUT_MS)
    setCall({ mode: record.mode, state: 'incoming', peer: null, error: null, localStream: null, remoteStream: null, reconnecting: false })

    void supabase
      .from('profiles')
      .select('*')
      .eq('id', record.caller_id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error('Error loading caller:', error)
        if (isCurrent(session)) updateCall({ peer: (data as Profile | null) ?? null })
      })
  }, [finishCall, updateCall])

  const acceptCall = useCallback(async () => {
    const session = sessionRef.current
    if (!session || session.direction !== 'incoming' || !session.callId || !session.offer) return
    if (session.ringTimer) clearTimeout(session.ringTimer)
    session.ringTimer = null
    const callId = session.callId
    updateCall({ state: 'connecting' })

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
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream))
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

  const rejectCall = useCallback(() => { void finishCall('rejected') }, [finishCall])
  const endCall = useCallback(() => { void finishCall('ended') }, [finishCall])

  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel(`calls-${userId}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'calls', filter: `callee_id=eq.${userId}` },
        (payload) => handleIncomingCall(payload.new as CallRecord)
      )
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'calls' },
        (payload) => handleCallUpdate(payload.new as CallRecord)
      )
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [userId, handleIncomingCall, handleCallUpdate])

  return { call, startCall, acceptCall, rejectCall, endCall }
}
