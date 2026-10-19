import { useEffect, useRef, useState, useCallback } from 'react'
import { Phone, PhoneOff, Mic, MicOff, Video, VideoOff, Video as VideoIcon } from 'lucide-react'
import Avatar from './Avatar'
import type { Profile } from '../types'
import { cn } from '../lib/utils'

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

interface Props {
  mode: 'voice' | 'video'
  displayName: string
  avatarProfile?: Profile
  onEnd: () => void
}

type CallStatus = 'connecting' | 'active' | 'failed'

export default function CallScreen({ mode, displayName, avatarProfile, onEnd }: Props) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [status, setStatus] = useState<CallStatus>('connecting')
  const [elapsed, setElapsed] = useState(0)
  const [muted, setMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Acquire media and start the call
  useEffect(() => {
    let cancelled = false
    const constraints: MediaStreamConstraints = {
      audio: true,
      video: mode === 'video' ? { facingMode: 'user' } : false,
    }

    async function start() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Media devices not available. Calls require HTTPS or localhost.')
        }
        const stream = await navigator.mediaDevices.getUserMedia(constraints)
        if (cancelled) {
          stream.getTracks().forEach(t => t.stop())
          return
        }
        streamRef.current = stream
        if (localVideoRef.current && mode === 'video') {
          localVideoRef.current.srcObject = stream
          await localVideoRef.current.play().catch(() => {})
        }
        setStatus('active')
      } catch (e: any) {
        console.error('Call media error:', e)
        if (cancelled) return
        const msg = e?.name === 'NotAllowedError'
          ? 'Microphone/camera access was denied. Allow access in your browser to start a call.'
          : e?.name === 'NotFoundError'
            ? 'No microphone or camera was found on this device.'
            : 'Could not start the call. Calls require HTTPS or localhost and browser permission.'
        setError(msg)
        setStatus('failed')
      }
    }

    start()
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
  }, [mode])

  // Call timer
  useEffect(() => {
    if (status !== 'active') return
    const t = setInterval(() => setElapsed(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [status])

  const toggleMute = useCallback(() => {
    const stream = streamRef.current
    if (!stream) return
    stream.getAudioTracks().forEach(track => { track.enabled = muted })
    setMuted(m => !m)
  }, [muted])

  const toggleCamera = useCallback(() => {
    const stream = streamRef.current
    if (!stream || mode !== 'video') return
    stream.getVideoTracks().forEach(track => { track.enabled = cameraOff })
    setCameraOff(c => !c)
  }, [cameraOff, mode])

  const handleEnd = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    onEnd()
  }, [onEnd])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gradient-to-b from-gray-900 to-black animate-scale-in">
      {/* Video / avatar area */}
      <div className="flex-1 relative flex items-center justify-center overflow-hidden">
        {mode === 'video' && status !== 'failed' ? (
          <>
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover"
            />
            {cameraOff && (
              <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center">
                {avatarProfile ? (
                  <Avatar profile={avatarProfile} size="xl" />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-gray-700" />
                )}
                <p className="mt-4 text-white/80 text-sm">Camera off</p>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center">
            {avatarProfile ? (
              <Avatar profile={avatarProfile} size="xl" />
            ) : (
              <div className="w-24 h-24 rounded-full bg-gray-700 flex items-center justify-center">
                <VideoIcon className="w-10 h-10 text-white/60" />
              </div>
            )}
            <h2 className="mt-4 text-white text-lg font-semibold">{displayName}</h2>
            <p className="mt-1 text-white/60 text-sm">
              {status === 'connecting' && (mode === 'video' ? 'Video calling…' : 'Voice calling…')}
              {status === 'active' && formatDuration(elapsed)}
              {status === 'failed' && 'Call failed'}
            </p>
          </div>
        )}
      </div>

      {/* Error banner */}
      {error && (
        <div className="px-4 py-2 bg-error-500/20 border-t border-error-500/30 text-center">
          <p className="text-xs text-error-200">{error}</p>
        </div>
      )}

      {/* Controls */}
      <div className="shrink-0 px-6 py-8 bg-black/40 backdrop-blur">
        <div className="max-w-md mx-auto">
          <div className="flex items-center justify-center gap-4">
            {status === 'failed' ? (
              <button
                onClick={handleEnd}
                className="px-6 h-14 rounded-full bg-white text-gray-900 font-medium hover:bg-gray-100 transition-colors"
              >
                Close
              </button>
            ) : (<>
            <button
              onClick={toggleMute}
              disabled={status !== 'active'}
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
                disabled={status !== 'active'}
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
              onClick={handleEnd}
              className="w-16 h-16 rounded-full bg-error-500 hover:bg-error-600 text-white flex items-center justify-center transition-colors"
              title="End call"
              aria-label="End call"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            </>)}
          </div>
          <p className="mt-4 text-center text-xs text-white/50">
            {status === 'active' ? (mode === 'video' ? 'Video call in progress' : 'Voice call in progress') : status === 'failed' ? 'Call failed' : 'Connecting…'}
          </p>
        </div>
      </div>
    </div>
  )
}
