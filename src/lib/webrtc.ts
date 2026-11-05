const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ],
}

export function createPeerConnection(): RTCPeerConnection {
  return new RTCPeerConnection(ICE_SERVERS)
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

export function describeMediaError(e: unknown): string {
  const name = (e as { name?: string })?.name
  if (name === 'NotAllowedError') return 'Microphone/camera access was denied. Allow access in your browser to start a call.'
  if (name === 'NotFoundError') return 'No microphone or camera was found on this device.'
  if (e instanceof Error && e.message.startsWith('Media devices')) return e.message
  return 'Could not start the call. Check your connection and browser permissions, then try again.'
}
