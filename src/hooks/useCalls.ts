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
  conversationId?: string | null
  label?: string | null
}

export interface CallParticipant {
  userId: string
  displayName: string
  avatarUrl: string | null
  state: 'ringing' | 'answered' | 'declined' | 'missed'
}

export interface RemotePeer {
  userId: string
  displayName: string
  avatarUrl: string | null
  stream: MediaStream | null
  connectionState: RTCPeerConnectionState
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
  isGroup: boolean
}

interface PeerEntry {
  userId: string
  pc: RTCPeerConnection
  stream: MediaStream | null
  polite: boolean
  makingOffer: boolean
  ignoreOffer: boolean
  // connection details that arrive before the remote description is set wait here
  pendingIce: RTCIceCandidateInit[]
  // signals for one peer are handled strictly one after another
  queue: Promise<void>
  restarted: boolean
}

interface CallSignal {
  id: string
  call_id: string
  sender_id: string
  recipient_id?: string
  kind: string
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit
}

interface CallSession {
  callId: string | null
  direction: 'outgoing' | 'incoming'
  callerId: string | null
  // offers/answers/candidates that arrived before we had a connection object for that person
  early: Map<string, CallSignal[]>
  mode: CallMode
  localStream: MediaStream | null
  screenSender: RTCRtpSender | null
  ringTimer: ReturnType<typeof setTimeout> | null
  activeStartTime: number | null
  peers: Map<string, PeerEntry>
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
  const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([])
  const sessionRef = useRef<CallSession | null>(null)
  const conversationIdRef = useRef<string | null>(null)
  const callIdRef = useRef<string | null>(null)
  const profilesRef = useRef<Map<string, Profile>>(new Map())
  const callRef = useRef<ActiveCall | null>(null)
  callRef.current = call

  const isCurrent = (session: CallSession) => sessionRef.current === session

  const updateCall = useCallback((patch: Partial<ActiveCall>) => {
    setCall(prev => (prev ? { ...prev, ...patch } : prev))
  }, [])

  const syncRemotePeers = useCallback((session: CallSession) => {
    const peers = [...session.peers.values()].map(entry => ({
      userId: entry.userId,
      displayName: profilesRef.current.get(entry.userId)?.display_name || 'Unknown',
      avatarUrl: profilesRef.current.get(entry.userId)?.avatar_url ?? null,
      stream: entry.stream,
      connectionState: entry.pc.connectionState,
    }))
    setRemotePeers(peers)

    const anyConnected = peers.some(p => p.connectionState === 'connected')
    const anyConnecting = peers.some(p => p.connectionState === 'connecting' || p.connectionState === 'new')
    if (sessionRef.current === session) {
      // the call screen plays this one (it used to stay null, so nothing was ever heard or seen)
      updateCall({ remoteStream: peers.find(p => p.stream)?.stream ?? null })
      if (anyConnected) {
        if (session.activeStartTime === null) session.activeStartTime = Date.now()
        updateCall({ state: 'active', error: null, reconnecting: peers.some(p => p.connectionState === 'disconnected') })
      } else if (anyConnecting && callIdRef.current) {
        updateCall({ state: 'connecting' })
      }
    }
  }, [updateCall])

  const teardown = useCallback(() => {
    const session = sessionRef.current
    sessionRef.current = null
    conversationIdRef.current = null
    callIdRef.current = null
    setParticipants([])
    setRemotePeers([])
    if (session?.ringTimer) clearTimeout(session.ringTimer)
    session?.peers.forEach(entry => entry.pc.close())
    stopStream(session?.localStream ?? null)
    setCall(null)
  }, [])

  const finishCall = useCallback(async (status: CallOutcome) => {
    const session = sessionRef.current
    const callId = session?.callId ?? null
    const convId = conversationIdRef.current
    const mode = session?.mode ?? 'voice'
    const peer = callRef.current?.peer ?? null
    const label = callRef.current?.label ?? null

    const durationSeconds = session?.activeStartTime
      ? Math.max(0, Math.round((Date.now() - session.activeStartTime) / 1000))
      : 0

    teardown()
    if (callId) await closeCallRecord(callId, status)

    if (convId) await insertCallMessage(convId, mode, status, durationSeconds)

    if (status === 'ended' && durationSeconds > 0) {
      setSummary({ mode, outcome: status, durationSeconds, peer, conversationId: convId, label })
    } else if (status === 'missed' || status === 'rejected') {
      setSummary({ mode, outcome: status, durationSeconds: 0, peer, conversationId: convId, label })
    }
  }, [teardown])

  const setParticipantState = useCallback(async (state: CallParticipant['state']) => {
    const callId = callIdRef.current
    if (!userId || !callId) return
    const { error } = await supabase
      .from('call_participants')
      .upsert({ call_id: callId, user_id: userId, state, updated_at: new Date().toISOString() })
    if (error) console.error('Error updating participant state:', error)
  }, [userId])

  const processSignal = useCallback(async (session: CallSession, entry: PeerEntry, signal: CallSignal) => {
    if (!isCurrent(session) || !session.callId) return
    const pc = entry.pc
    try {
      if (signal.kind === 'ice') {
        const candidate = signal.payload as RTCIceCandidateInit
        // a candidate that beats the offer must wait, otherwise the browser throws it away
        if (!pc.remoteDescription) { entry.pendingIce.push(candidate); return }
        await pc.addIceCandidate(candidate).catch(e => { if (!entry.ignoreOffer) console.error('Error adding ICE candidate:', e) })
        return
      }

      const description = signal.payload as RTCSessionDescriptionInit
      const offerCollision = description.type === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable')
      entry.ignoreOffer = !entry.polite && offerCollision
      if (entry.ignoreOffer) return

      await pc.setRemoteDescription(description)
      for (const candidate of entry.pendingIce.splice(0)) {
        await pc.addIceCandidate(candidate).catch(() => {})
      }
      if (description.type === 'offer') {
        await pc.setLocalDescription(await pc.createAnswer())
        if (!isCurrent(session) || !session.callId) return
        const { error } = await supabase.from('call_signals').insert({
          call_id: session.callId,
          sender_id: userId!,
          recipient_id: signal.sender_id,
          kind: 'answer',
          payload: pc.localDescription!.toJSON(),
        })
        if (error) console.error('Error sending answer:', error)
      }
    } catch (e) {
      console.error('Error handling signal:', e)
    }
  }, [userId])

  const enqueueSignal = useCallback((session: CallSession, entry: PeerEntry, signal: CallSignal) => {
    entry.queue = entry.queue.then(() => processSignal(session, entry, signal)).catch(() => {})
  }, [processSignal])

  const createPeer = useCallback((session: CallSession, peerUserId: string, polite: boolean): PeerEntry => {
    const pc = createPeerConnection()
    const entry: PeerEntry = { userId: peerUserId, pc, stream: null, polite, makingOffer: false, ignoreOffer: false, pendingIce: [], queue: Promise.resolve(), restarted: false }
    session.peers.set(peerUserId, entry)

    session.localStream?.getTracks().forEach(track => pc.addTrack(track, session.localStream!))

    pc.ontrack = (event) => {
      entry.stream = event.streams[0] ?? null
      if (isCurrent(session)) syncRemotePeers(session)
    }
    pc.onconnectionstatechange = () => {
      if (!isCurrent(session)) return
      if (pc.connectionState === 'failed') {
        const giveUp = () => updateCall({ state: 'failed', error: 'A connection could not be established. Check your network and try again.' })
        if (!entry.polite && !entry.restarted) {
          // the caller side gets one automatic retry with fresh network routes
          entry.restarted = true
          try { pc.restartIce() } catch { giveUp() }
        } else if (entry.polite) {
          // the other side may be retrying: give it a few seconds before showing an error
          setTimeout(() => { if (isCurrent(session) && pc.connectionState === 'failed') giveUp() }, 8000)
        } else {
          giveUp()
        }
      }
      syncRemotePeers(session)
    }
    pc.onicecandidate = (event) => {
      if (!event.candidate || !isCurrent(session) || !session.callId) return
      void supabase.from('call_signals').insert({
        call_id: session.callId,
        sender_id: userId,
        recipient_id: peerUserId,
        kind: 'ice',
        payload: event.candidate.toJSON(),
      }).then(({ error }) => { if (error) console.error('Error sending ICE:', error) })
    }
    pc.onnegotiationneeded = async () => {
      // The person who called is the one who makes the first offer. If we answered the call, wait for their
      // offer instead of sending our own at the same moment (two offers at once confuses the connection).
      if (session.direction === 'incoming' && peerUserId === session.callerId && !pc.remoteDescription) return
      try {
        entry.makingOffer = true
        await pc.setLocalDescription()
        if (!isCurrent(session) || !session.callId) return
        const { error } = await supabase.from('call_signals').insert({
          call_id: session.callId,
          sender_id: userId,
          recipient_id: peerUserId,
          kind: 'offer',
          payload: pc.localDescription!.toJSON(),
        })
        if (error) console.error('Error sending offer:', error)
      } catch (e) {
        console.error('Negotiation error:', e)
      } finally {
        entry.makingOffer = false
      }
    }

    // replay anything that arrived before this connection object existed
    const early = session.early.get(peerUserId)
    if (early) {
      session.early.delete(peerUserId)
      early.forEach(sig => enqueueSignal(session, entry, sig))
    }

    return entry
  }, [userId, syncRemotePeers, updateCall, enqueueSignal])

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
    ;(profileRows || []).forEach(p => profilesRef.current.set(p.id, p as Profile))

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

    // Mesh: everyone who answered shares media with everyone else. The caller
    // (impolite side) creates the connection to each answerer.
    const session = sessionRef.current
    if (!session || session.callId !== callId || !session.localStream) return
    data.filter(p => p.user_id !== userId && p.state === 'answered').forEach(p => {
      if (!session.peers.has(p.user_id) && session.direction === 'outgoing') {
        createPeer(session, p.user_id, false)
        syncRemotePeers(session)
      }
    })
  }, [userId, createPeer, syncRemotePeers])

  const handleSignal = useCallback((signal: CallSignal) => {
    const session = sessionRef.current
    if (!session || session.callId !== signal.call_id) return
    if (signal.sender_id === userId) return
    if (signal.kind !== 'offer' && signal.kind !== 'answer' && signal.kind !== 'ice') return

    let entry = session.peers.get(signal.sender_id)
    if (!entry) {
      if (signal.kind !== 'offer') {
        // keep it for when we have a connection object for this person
        const list = session.early.get(signal.sender_id) ?? []
        list.push(signal)
        session.early.set(signal.sender_id, list)
        return
      }
      entry = createPeer(session, signal.sender_id, true)
    }
    enqueueSignal(session, entry, signal)
  }, [createPeer, enqueueSignal, userId])

  const startCall = useCallback(async (conversationId: string, peer: Profile | null, mode: CallMode, label: string) => {
    if (!userId || sessionRef.current) return
    const session: CallSession = { callId: null, direction: 'outgoing', callerId: userId ?? null, early: new Map(), mode, localStream: null, screenSender: null, ringTimer: null, activeStartTime: null, peers: new Map() }
    sessionRef.current = session
    conversationIdRef.current = conversationId
    setSummary(null)
    setCall({ mode, state: 'connecting', peer, label, error: null, localStream: null, remoteStream: null, reconnecting: false, screenSharing: false, isGroup: peer === null })

    try {
      const localStream = await acquireMedia(mode)
      if (!isCurrent(session)) {
        stopStream(localStream)
        return
      }
      session.localStream = localStream
      updateCall({ localStream })

      const { data, error } = await supabase
        .from('calls')
        .insert({ conversation_id: conversationId, caller_id: userId, callee_id: peer?.id ?? null, mode, offer: { type: 'offer', sdp: '' } })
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
      void setParticipantState('answered')
      session.ringTimer = setTimeout(() => { void finishCall('missed') }, RING_TIMEOUT_MS)
    } catch (e) {
      console.error('Error starting call:', e)
      if (isCurrent(session)) updateCall({ state: 'failed', error: describeMediaError(e) })
    }
  }, [userId, updateCall, finishCall, setParticipantState])

  const handleIncomingCall = useCallback((record: CallRecord) => {
    if (sessionRef.current) {
      void closeCallRecord(record.id, 'rejected')
      return
    }
    const session: CallSession = {
      callId: record.id,
      direction: 'incoming',
      callerId: record.caller_id,
      early: new Map(),
      mode: record.mode,
      localStream: null,
      screenSender: null,
      ringTimer: null,
      activeStartTime: null,
      peers: new Map(),
    }
    sessionRef.current = session
    conversationIdRef.current = record.conversation_id
    callIdRef.current = record.id
    session.ringTimer = setTimeout(() => { void finishCall('missed') }, RING_TIMEOUT_MS)
    setSummary(null)
    void setParticipantState('ringing')
    setCall({ mode: record.mode, state: 'incoming', peer: null, label: '', error: null, localStream: null, remoteStream: null, reconnecting: false, screenSharing: false, isGroup: record.callee_id === null })

    void supabase
      .from('profiles')
      .select('*')
      .eq('id', record.caller_id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error('Error loading caller:', error)
        const profile = (data as Profile | null) ?? null
        if (profile) profilesRef.current.set(profile.id, profile)
        if (isCurrent(session)) updateCall({ peer: profile, label: profile?.display_name || 'Unknown' })
      })
  }, [finishCall, updateCall, setParticipantState])

  const acceptCall = useCallback(async () => {
    const session = sessionRef.current
    if (!session || session.direction !== 'incoming' || !session.callId) return
    if (session.ringTimer) clearTimeout(session.ringTimer)
    session.ringTimer = null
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

      // Connect to everyone who already answered (e.g. caller + earlier accepters)
      if (session.callId) {
        const { data: answeredRows } = await supabase
          .from('call_participants')
          .select('user_id, state')
          .eq('call_id', session.callId)
          .eq('state', 'answered')
        ;(answeredRows || []).forEach(p => {
          if (p.user_id !== userId && !session.peers.has(p.user_id)) {
            createPeer(session, p.user_id, true)
          }
        })
        syncRemotePeers(session)
        void loadParticipants(session.callId)
      }
    } catch (e) {
      console.error('Error accepting call:', e)
      if (isCurrent(session)) updateCall({ state: 'failed', error: describeMediaError(e) })
    }
  }, [updateCall, setParticipantState])

  const handleCallUpdate = useCallback((record: CallRecord) => {
    const session = sessionRef.current
    if (!session || session.callId !== record.id) return
    if (record.status === 'ringing' || record.status === 'accepted') return
    teardown()
  }, [teardown])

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
    if (!session?.localStream) return

    if (call?.screenSharing) {
      const sender = session.screenSender
      if (sender) {
        const videoTrack = session.localStream.getVideoTracks()[0]
        if (videoTrack) await sender.replaceTrack(videoTrack).catch(() => {})
      }
      session.screenSender = null
      updateCall({ screenSharing: false })
      return
    }

    try {
      const screenStream = await acquireScreenShare()
      if (!screenStream || !isCurrent(session)) return
      const screenTrack = screenStream.getVideoTracks()[0]
      const firstSender = [...session.peers.values()][0]
      const sender = firstSender?.pc.getSenders().find(s => s.track?.kind === 'video')
      if (!sender) return
      await sender.replaceTrack(screenTrack)
      session.screenSender = sender
      screenTrack.onended = () => {
        if (!isCurrent(session)) return
        const originalTrack = session.localStream?.getVideoTracks()[0]
        if (originalTrack && sender) sender.replaceTrack(originalTrack).catch(() => {})
        session.screenSender = null
        updateCall({ screenSharing: false })
      }
      updateCall({ screenSharing: true })
    } catch (e) {
      console.error('Error starting screen share:', e)
    }
  }, [call?.screenSharing, updateCall])

  // Handlers change identity often; keep the latest ones in a ref so the realtime channel is subscribed once
  // per user. (Re-subscribing in the middle of a call could drop the very signals that set it up.)
  const handlers = useRef({ handleIncomingCall, handleCallUpdate, handleSignal, loadParticipants })
  handlers.current = { handleIncomingCall, handleCallUpdate, handleSignal, loadParticipants }

  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel(`calls-${userId}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'calls' },
        (payload) => {
          const record = payload.new as CallRecord
          if (record.caller_id === userId) return
          if (record.callee_id && record.callee_id !== userId) return
          handlers.current.handleIncomingCall(record)
        }
      )
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'calls' },
        (payload) => handlers.current.handleCallUpdate(payload.new as CallRecord)
      )
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'call_signals' },
        (payload) => handlers.current.handleSignal(payload.new as CallSignal)
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'call_participants' },
        () => { if (callIdRef.current) void handlers.current.loadParticipants(callIdRef.current) }
      )
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [userId])

  return { call, summary, participants, remotePeers, startCall, acceptCall, rejectCall, endCall, flipCamera, toggleScreenShare, dismissSummary }
}
