import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { PhoneOff, Mic, MicOff, Video, VideoOff } from 'lucide-react'
import Avatar from './Avatar'
import type { CallMode, Profile } from '../types'
import type { CallState } from '../hooks/useCalls'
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
  displayName: string
  avatarProfile?: Profile | null
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  error: string | null
  onEnd: () => void
}

interface DragState {
  pointerX: number
  pointerY: number
  offsetX: number
  offsetY: number
}

const controlButton = 'w-14 h-14 rounded-full flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white'

export default function CallScreen({ mode, state, reconnecting, displayName, avatarProfile, localStream, remoteStream, error, onEnd }: Props) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const remoteAudioRef = useRef<HTMLAudioElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [muted, setMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)
  const [selfOffset, setSelfOffset] = useState({ x: 0, y: 0 })

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream
  }, [localStream, mode, cameraOff])

  useEffect(() => {
    const el = mode === 'video' ? remoteVideoRef.current : remoteAudioRef.current
    if (el) el.srcObject = remoteStream
  }, [remoteStream, mode])

  useEffect(() => {
    if (state !== 'active') return
    const t = setInterval(() => setElapsed(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [state])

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

  const showRemoteVideo = mode === 'video' && !!remoteStream
  const showSelfView = mode === 'video' && !!localStream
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
      : (mode === 'video' ? 'Video call in progress' : 'Voice call in progress'))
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
        {showRemoteVideo && (
          <video ref={remoteVideoRef} autoPlay playsInline className="absolute inset-0 w-full h-full object-cover" />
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
            {cameraOff ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs text-white/70">
                <VideoOff className="w-5 h-5" />
                Camera off
              </div>
            ) : (
              <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover pointer-events-none" />
            )}
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="mx-4 mb-3 rounded-xl bg-error-500/20 border border-error-500/30 px-4 py-2.5 text-center">
          <p className="text-sm text-error-200">{error}</p>
        </div>
      )}

      <div className="shrink-0 px-6 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="max-w-md mx-auto">
          <div className="flex items-center justify-center gap-5">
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
    </div>
  )
}
