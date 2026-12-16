// STUN lets two devices find each other on simple networks. Phones on mobile data, strict Wi-Fi or
// corporate networks usually also need a TURN relay, otherwise the call stays on "Connecting...".
// Add one in your .env (see .env.example):
//   VITE_ICE_SERVERS = a JSON array exactly as your TURN provider gives it, or
//   VITE_TURN_URLS / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL
function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ]
  const env = import.meta.env
  if (env.VITE_ICE_SERVERS) {
    try {
      const extra = JSON.parse(env.VITE_ICE_SERVERS)
      if (Array.isArray(extra)) servers.push(...extra)
    } catch {
      console.error('VITE_ICE_SERVERS is not valid JSON, ignoring it.')
    }
  }
  const urls = env.VITE_TURN_URLS?.split(',').map(u => u.trim()).filter(Boolean)
  if (urls?.length && env.VITE_TURN_USERNAME && env.VITE_TURN_CREDENTIAL) {
    servers.push({ urls, username: env.VITE_TURN_USERNAME, credential: env.VITE_TURN_CREDENTIAL })
  }
  return servers
}

const RTC_CONFIG: RTCConfiguration = { iceServers: buildIceServers() }

export function createPeerConnection(): RTCPeerConnection {
  return new RTCPeerConnection(RTC_CONFIG)
}

export async function acquireMedia(mode: 'voice' | 'video'): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Media devices not available. Calls require HTTPS or localhost.')
  }
  return navigator.mediaDevices.getUserMedia({
    audio: true,
    video: mode === 'video' ? { facingMode: 'user' } : false,
  })
}

// Resolves once all ICE candidates are embedded in the local description, so the
// offer/answer can be sent in a single step instead of trickling candidates separately.
export function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 4000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', check)
      resolve()
    }
    const check = () => {
      if (pc.iceGatheringState === 'complete') finish()
    }
    const timer = setTimeout(finish, timeoutMs)
    pc.addEventListener('icegatheringstatechange', check)
  })
}

export async function flipCamera(localStream: MediaStream): Promise<void> {
  const videoTrack = localStream.getVideoTracks()[0]
  if (!videoTrack) return
  const currentFacing = (videoTrack.getSettings().facingMode as string) || 'user'
  const newFacing = currentFacing === 'user' ? 'environment' : 'user'
  try {
    const newTrack = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { exact: newFacing } },
      audio: false,
    })
    const [replacement] = newTrack.getVideoTracks()
    if (!replacement) return
    videoTrack.stop()
    localStream.removeTrack(videoTrack)
    localStream.addTrack(replacement)
  } catch {
    // Some devices (desktop) don't support facingMode:exact; fall back to toggle via constraints
    await videoTrack.applyConstraints({ advanced: [{ facingMode: newFacing } as MediaTrackConstraintSet] }).catch(() => {})
  }
}

export async function getSpeakerDevices(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices.filter(d => d.kind === 'audiooutput')
}

export async function setSpeakerSink(el: HTMLMediaElement | null, deviceId: string): Promise<boolean> {
  if (!el) return false
  const sink = el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }
  if (!sink.setSinkId) return false
  try {
    await sink.setSinkId(deviceId)
    return true
  } catch {
    return false
  }
}

export async function acquireScreenShare(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getDisplayMedia) return null
  return navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
}

export function describeMediaError(e: unknown): string {
  const name = (e as { name?: string })?.name
  if (name === 'NotAllowedError') return 'Microphone/camera access was denied. Allow access in your browser to start a call.'
  if (name === 'NotFoundError') return 'No microphone or camera was found on this device.'
  if (name === 'NotReadableError') return 'Your microphone or camera is being used by another app. Close it and try again.'
  if (e instanceof Error && e.message.startsWith('Media devices')) return e.message
  return 'Could not start the call. Check your connection and browser permissions, then try again.'
}
