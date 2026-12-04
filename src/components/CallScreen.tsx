import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { PhoneOff, Mic, MicOff, Video, VideoOff, FlipHorizontal, Volume2, MonitorUp, RotateCcw } from 'lucide-react'
import Avatar from './Avatar'
import type { CallMode, Profile } from '../types'
import type { CallState, CallSummary, CallParticipant, RemotePeer } from '../hooks/useCalls'
import { getSpeakerDevices, setSpeakerSink } from '../lib/webrtc'
import { cn } from '../lib/utils'

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

interface Props {
  mode: CallMode
  state: CallState
  reconnecting: boolean
  screenSharing: boolean
  displayName: string
  avatarProfile?: Profile | null
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  remotePeers: RemotePeer[]
  error: string | null
  summary: CallSummary | null
  participants: CallParticipant[]
  isGroup: boolean
  onEnd: () => void
  onFlipCamera: () => void
  onToggleScreenShare: () => void
  onDismissSummary: () => void
}

interface DragState {
  pointerX: number
  pointerY: number
  offsetX: number
  offsetY: number
}

const controlButton = 'w-14 h-14 rounded-full flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white'

export default function CallScreen({ mode, state, reconnecting, screenSharing, displayName, avatarProfile, localStream, remoteStream, remotePeers, error, summary, participants, isGroup, onEnd, onFlipCamera, onToggleScreenShare, onDismissSummary }: Props) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const gridVideoRefs = useRef<Map<string, HTMLVideoElement>>(new Map())
  const featuredVideoRef = useRef<HTMLVideoElement>(null)
  const remoteAudioRef = useRef<HTMLAudioElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [muted, setMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)
  const [selfOffset, setSelfOffset] = useState({ x: 0, y: 0 })
  const [speakerOn, setSpeakerOn] = useState(false)
  const [speakerAvailable, setSpeakerAvailable] = useState(false)

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream
  }, [localStream, mode, cameraOff])

  useEffect(() => {
    const el = mode === 'video' ? featuredVideoRef.current : remoteAudioRef.current
    if (el) el.srcObject = remoteStream
  }, [remoteStream, mode])

  useEffect(() => {
    gridVideoRefs.current.forEach((el, uid) => {
      const peer = remotePeers.find(p => p.userId === uid)
      if (peer && el.srcObject !== peer.stream) el.srcObject = peer.stream
    })
    gridVideoRefs.current.forEach((el, uid) => {
      if (!remotePeers.some(p => p.userId === uid)) gridVideoRefs.current.delete(uid)
    })
  }, [remotePeers])

  useEffect(() => {
    if (state !== 'active') return
    const t = setInterval(() => setElapsed(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [state])

  useEffect(() => {
    getSpeakerDevices().then(devices => setSpeakerAvailable(devices.length > 1))
  }, [])

  function toggleMute() {
    const next = !muted
    localStream?.getAudioTracks().forEach(track => { track.enabled = !next })
    setMuted(next)
  }

  function toggleCamera() {
    const next = !cameraOff
    localStream?.getVideoTracks().forEach(track => { track.enabled = !next })
    setCameraOff(next)
  }

  async function toggleSpeaker() {
    const next = !speakerOn
    setSpeakerOn(next)
    if (next) {
      const devices = await getSpeakerDevices()
      const external = devices.find(d => d.deviceId !== 'default' && d.deviceId !== 'communications')
      if (external) await setSpeakerSink(remoteAudioRef.current, external.deviceId)
      else if (devices.length > 1) await setSpeakerSink(remoteAudioRef.current, devices[devices.length - 1].deviceId)
    } else {
      await setSpeakerSink(remoteAudioRef.current, 'default')
    }
  }

  function startSelfDrag(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { pointerX: e.clientX, pointerY: e.clientY, offsetX: selfOffset.x, offsetY: selfOffset.y }
  }

  function moveSelfDrag(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag) return
    setSelfOffset({
      x: drag.offsetX + e.clientX - drag.pointerX,
      y: drag.offsetY + e.clientY - drag.pointerY,
    })
  }

  function endSelfDrag() {
    dragRef.current = null
  }

  const statusDot = (participant: CallParticipant) => participant.state === 'answered'
    ? 'bg-success-500'
    : participant.state === 'ringing'
      ? 'bg-warning-400 animate-pulse'
      : 'bg-gray-600'
  const statusText = (participant: CallParticipant) => participant.state === 'answered'
    ? 'Answered'
    : participant.state === 'ringing'
      ? 'Ringing…'
      : participant.state === 'declined'
        ? 'Declined'
        : 'No answer'

  const showRemoteVideo = mode === 'video' && !!remoteStream
  const showSelfView = mode === 'video' && !!localStream
  const gridPeers = remotePeers.filter(p => p.connectionState !== 'failed')
  const isMesh = isGroup && gridPeers.length > 0
  const statusLabel = state === 'active'
    ? (reconnecting ? 'Reconnecting…' : formatDuration(elapsed))
    : state === 'ringing'
      ? 'Ringing…'
      : state === 'failed'
        ? 'Call failed'
        : 'Connecting…'
  const footerText = state === 'active'
    ? (reconnecting
      ? 'Connection lost. Trying to reconnect.'
      : (screenSharing ? 'Sharing your screen' : mode === 'video' ? 'Video call in progress' : 'Voice call in progress'))
    : state === 'failed'
      ? 'The call did not connect.'
      : state === 'ringing'
        ? 'Waiting for them to answer'
        : 'Setting up the call…'

  return (
    <div className="app-height fixed inset-0 z-50 flex flex-col bg-gray-950 text-white animate-scale-in">
      <div className="shrink-0 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 text-center">
        <h2 className="text-base font-semibold truncate">{displayName}</h2>
        <p className={cn('text-sm tabular-nums', reconnecting ? 'text-warning-300' : 'text-white/60')}>{statusLabel}</p>
      </div>

      <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        {isMesh && mode === 'video' ? (
          <div className={cn(
            'w-full h-full p-3 grid gap-2',
            gridPeers.length === 1 ? 'grid-cols-1 grid-rows-1' : 'grid-cols-2',
          )}>
            {gridPeers.map(peer => (
              <div key={peer.userId} className="relative rounded-2xl overflow-hidden bg-gray-900 border border-white/10">
                {peer.stream ? (
                  <video
                    ref={el => { if (el) gridVideoRefs.current.set(peer.userId, el); else gridVideoRefs.current.delete(peer.userId) }}
                    autoPlay playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <span className="w-14 h-14 rounded-full bg-gray-800 flex items-center justify-center text-base font-semibold text-white/70">
                      {peer.displayName.charAt(0).toUpperCase()}
                    </span>
                  </div>
                )}
                <span className="absolute bottom-2 left-2 rounded-lg bg-black/50 px-2 py-0.5 text-xs text-white max-w-[80%] truncate">
                  {peer.displayName}
                </span>
                {peer.connectionState === 'connecting' && (
                  <span className="absolute top-2 left-2 rounded-lg bg-warning-500/80 px-2 py-0.5 text-[10px] text-white">Connecting…</span>
                )}
              </div>
            ))}
            {showSelfView && (
              <div className="relative rounded-2xl overflow-hidden bg-gray-900 border border-white/10">
                {cameraOff || screenSharing ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs text-white/70">
                    <VideoOff className="w-5 h-5" />
                    {screenSharing ? 'Sharing screen' : 'Camera off'}
                  </div>
                ) : (
                  <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                )}
                <span className="absolute bottom-2 left-2 rounded-lg bg-black/50 px-2 py-0.5 text-xs text-white">You</span>
              </div>
            )}
          </div>
        ) : (<>
        {showRemoteVideo && (
          <video ref={featuredVideoRef} autoPlay playsInline className="absolute inset-0 w-full h-full object-cover" />
        )}
        {mode === 'voice' && <audio ref={remoteAudioRef} autoPlay />}

        {!showRemoteVideo && (
          avatarProfile ? (
            <Avatar profile={avatarProfile} size="xl" />
          ) : (
            <div className="w-24 h-24 rounded-full bg-gray-800" />
          )
        )}

        {showSelfView && (
          <div
            onPointerDown={startSelfDrag}
            onPointerMove={moveSelfDrag}
            onPointerUp={endSelfDrag}
            onPointerCancel={endSelfDrag}
            style={{ transform: `translate(${selfOffset.x}px, ${selfOffset.y}px)` }}
            className="absolute bottom-4 right-4 w-28 sm:w-40 aspect-video rounded-xl overflow-hidden bg-gray-800 border border-white/20 touch-none cursor-grab active:cursor-grabbing select-none"
            aria-label="Your camera preview. Drag to move."
          >
            {cameraOff || screenSharing ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs text-white/70">
                <VideoOff className="w-5 h-5" />
                {screenSharing ? 'Sharing screen' : 'Camera off'}
              </div>
            ) : (
              <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover pointer-events-none" />
            )}
          </div>
        )}
        </>)}</div>

      {isGroup && participants.length > 0 && (
        <div className="shrink-0 mx-4 mb-3 rounded-2xl bg-white/5 border border-white/10 px-4 py-3 max-h-40 overflow-y-auto scrollbar-thin">
          <p className="text-[11px] uppercase tracking-wide text-white/40 mb-2">Participants</p>
          <ul className="space-y-2">
            {participants.map(p => (
              <li key={p.userId} className="flex items-center gap-2.5 text-sm">
                <span className={cn('w-2 h-2 rounded-full shrink-0', statusDot(p))} aria-hidden />
                <span className="flex-1 min-w-0 truncate">{p.displayName}</span>
                <span className="text-xs text-white/50 shrink-0">{statusText(p)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div role="alert" className="mx-4 mb-3 rounded-xl bg-error-500/20 border border-error-500/30 px-4 py-2.5 text-center">
          <p className="text-sm text-error-200">{error}</p>
        </div>
      )}

      <div className="shrink-0 px-6 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="max-w-md mx-auto">
          <div className="flex items-center justify-center gap-4 flex-wrap">
            {state === 'failed' ? (
              <button
                onClick={onEnd}
                className="px-8 h-14 rounded-full bg-white text-gray-900 font-medium hover:bg-gray-100 transition-colors"
              >
                Close
              </button>
            ) : (<>
              <button
                onClick={toggleMute}
                disabled={!localStream}
                className={cn(controlButton, muted ? 'bg-white text-gray-900' : 'bg-white/15 text-white hover:bg-white/25')}
                title={muted ? 'Unmute' : 'Mute'}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={muted}
              >
                {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              </button>

              {mode === 'video' && (
                <button
                  onClick={toggleCamera}
                  disabled={!localStream}
                  className={cn(controlButton, cameraOff ? 'bg-white text-gray-900' : 'bg-white/15 text-white hover:bg-white/25')}
                  title={cameraOff ? 'Turn camera on' : 'Turn camera off'}
                  aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
                  aria-pressed={cameraOff}
                >
                  {cameraOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
                </button>
              )}

              {mode === 'video' && (
                <button
                  onClick={onFlipCamera}
                  disabled={!localStream}
                  className={cn(controlButton, 'bg-white/15 text-white hover:bg-white/25')}
                  title="Flip camera"
                  aria-label="Flip camera"
                >
                  <FlipHorizontal className="w-6 h-6" />
                </button>
              )}

              {speakerAvailable && (
                <button
                  onClick={toggleSpeaker}
                  className={cn(controlButton, speakerOn ? 'bg-white text-gray-900' : 'bg-white/15 text-white hover:bg-white/25')}
                  title={speakerOn ? 'Turn off speaker' : 'Turn on speaker'}
                  aria-label={speakerOn ? 'Turn off speaker' : 'Turn on speaker'}
                  aria-pressed={speakerOn}
                >
                  <Volume2 className="w-6 h-6" />
                </button>
              )}

              {mode === 'video' && (
                <button
                  onClick={onToggleScreenShare}
                  disabled={!localStream}
                  className={cn(controlButton, screenSharing ? 'bg-white text-gray-900' : 'bg-white/15 text-white hover:bg-white/25')}
                  title={screenSharing ? 'Stop screen share' : 'Share screen'}
                  aria-label={screenSharing ? 'Stop screen share' : 'Share screen'}
                  aria-pressed={screenSharing}
                >
                  <MonitorUp className="w-6 h-6" />
                </button>
              )}

              <button
                onClick={onEnd}
                className="w-16 h-16 rounded-full bg-error-500 hover:bg-error-600 text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                title="End call"
                aria-label="End call"
              >
                <PhoneOff className="w-7 h-7" />
              </button>
            </>)}
          </div>
          <p className="mt-4 text-center text-xs text-white/50">{footerText}</p>
        </div>
      </div>

      {summary && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-950/80 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center animate-scale-in">
            <div className={cn(
              'w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4',
              summary.outcome === 'ended' ? 'bg-primary-500/10' : 'bg-error-500/10'
            )}>
              {summary.mode === 'video' ? (
                <Video className={cn('w-8 h-8', summary.outcome === 'ended' ? 'text-primary-600 dark:text-primary-400' : 'text-error-600 dark:text-error-400')} />
              ) : (
                <PhoneOff className={cn('w-8 h-8', summary.outcome === 'ended' ? 'text-primary-600 dark:text-primary-400' : 'text-error-600 dark:text-error-400')} />
              )}
            </div>
            <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-1">
              {summary.outcome === 'ended'
                ? `${summary.mode === 'video' ? 'Video' : 'Voice'} call ended`
                : summary.outcome === 'missed'
                  ? 'Missed call'
                  : 'Call declined'}
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
              {summary.outcome === 'ended'
                ? `Duration: ${formatDuration(summary.durationSeconds)}`
                : summary.peer?.display_name
                  ? `${summary.peer.display_name} ${summary.outcome === 'missed' ? 'missed your call' : 'declined the call'}`
                  : summary.outcome === 'missed' ? 'The call was not answered' : 'The call was declined'}
            </p>
            <div className="flex gap-2 justify-center">
              {summary.outcome === 'ended' && summary.durationSeconds > 0 && (
                <button
                  onClick={onDismissSummary}
                  className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white font-medium rounded-xl px-4 py-2.5 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  Call back
                </button>
              )}
              <button
                onClick={onDismissSummary}
                className="bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-medium rounded-xl px-4 py-2.5 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
