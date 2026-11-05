import { useEffect, useRef, useState } from 'react'
import { PhoneOff, Mic, MicOff, Video, VideoOff, Video as VideoIcon } from 'lucide-react'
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
  displayName: string
  avatarProfile?: Profile | null
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  error: string | null
  onEnd: () => void
}

export default function CallScreen({ mode, state, displayName, avatarProfile, localStream, remoteStream, error, onEnd }: Props) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const remoteAudioRef = useRef<HTMLAudioElement>(null)
  const [elapsed, setElapsed] = useState(0)
  const [muted, setMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)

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

  const showRemoteVideo = mode === 'video' && !!remoteStream
  const statusLabel = state === 'active'
    ? formatDuration(elapsed)
    : state === 'ringing'
      ? 'Ringing...'
      : state === 'failed'
        ? 'Call failed'
        : 'Connecting…'
  const footerText = state === 'active'
    ? (mode === 'video' ? 'Video call in progress' : 'Voice call in progress')
    : state === 'failed'
      ? 'Call failed'
      : state === 'ringing'
        ? 'Waiting for them to answer'
        : 'Connecting…'

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gradient-to-b from-gray-900 to-black animate-scale-in">
      <div className="flex-1 relative flex items-center justify-center overflow-hidden">
        {showRemoteVideo && (
          <video ref={remoteVideoRef} autoPlay playsInline className="absolute inset-0 w-full h-full object-cover" />
        )}
        {mode === 'voice' && <audio ref={remoteAudioRef} autoPlay />}

        {!showRemoteVideo && (
          <div className="flex flex-col items-center justify-center">
            {avatarProfile ? (
              <Avatar profile={avatarProfile} size="xl" />
            ) : (
              <div className="w-24 h-24 rounded-full bg-gray-700 flex items-center justify-center">
                <VideoIcon className="w-10 h-10 text-white/60" />
              </div>
            )}
            <h2 className="mt-4 text-white text-lg font-semibold">{displayName}</h2>
            <p className="mt-1 text-white/60 text-sm">{statusLabel}</p>
          </div>
        )}

        {mode === 'video' && localStream && (
          cameraOff ? (
            <div className="absolute bottom-4 right-4 w-28 sm:w-40 aspect-video rounded-xl bg-gray-800 border border-white/20 flex items-center justify-center text-xs text-white/70">
              Camera off
            </div>
          ) : (
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-4 right-4 w-28 sm:w-40 aspect-video rounded-xl object-cover bg-gray-800 border border-white/20 shadow-lg"
            />
          )
        )}
      </div>

      {error && (
        <div className="px-4 py-2 bg-error-500/20 border-t border-error-500/30 text-center">
          <p className="text-xs text-error-200">{error}</p>
        </div>
      )}

      <div className="shrink-0 px-6 py-8 bg-black/40 backdrop-blur">
        <div className="max-w-md mx-auto">
          <div className="flex items-center justify-center gap-4">
            {state === 'failed' ? (
              <button
                onClick={onEnd}
                className="px-6 h-14 rounded-full bg-white text-gray-900 font-medium hover:bg-gray-100 transition-colors"
              >
                Close
              </button>
            ) : (<>
              <button
                onClick={toggleMute}
                disabled={!localStream}
                className={cn(
                  'w-14 h-14 rounded-full flex items-center justify-center transition-all disabled:opacity-40',
                  muted
                    ? 'bg-white text-gray-900'
                    : 'bg-white/15 text-white hover:bg-white/25'
                )}
                title={muted ? 'Unmute' : 'Mute'}
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              </button>

              {mode === 'video' && (
                <button
                  onClick={toggleCamera}
                  disabled={!localStream}
                  className={cn(
                    'w-14 h-14 rounded-full flex items-center justify-center transition-all disabled:opacity-40',
                    cameraOff
                      ? 'bg-white text-gray-900'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  )}
                  title={cameraOff ? 'Turn camera on' : 'Turn camera off'}
                  aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
                >
                  {cameraOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
                </button>
              )}

              <button
                onClick={onEnd}
                className="w-16 h-16 rounded-full bg-error-500 hover:bg-error-600 text-white flex items-center justify-center transition-colors"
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
