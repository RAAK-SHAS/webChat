import { PhoneOff, Phone, Video as VideoIcon } from 'lucide-react'
import Avatar from './Avatar'
import type { CallMode, Profile } from '../types'

interface Props {
  mode: CallMode
  caller: Profile | null
  onAccept: () => void
  onReject: () => void
}

export default function IncomingCallModal({ mode, caller, onAccept, onReject }: Props) {
  const name = caller?.display_name || 'Unknown caller'
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-gradient-to-b from-gray-900 to-black animate-scale-in px-6">
      <div className="flex flex-col items-center text-center">
        {caller ? (
          <Avatar profile={caller} size="xl" />
        ) : (
          <div className="w-24 h-24 rounded-full bg-gray-700 flex items-center justify-center">
            <VideoIcon className="w-10 h-10 text-white/60" />
          </div>
        )}
        <h2 className="mt-5 text-white text-xl font-semibold">{name}</h2>
        <p className="mt-1 text-white/60 text-sm">
          Incoming {mode === 'video' ? 'video' : 'voice'} call...
        </p>
      </div>

      <div className="mt-12 flex items-center gap-12">
        <div className="flex flex-col items-center gap-2">
          <button
            onClick={onReject}
            className="w-16 h-16 rounded-full bg-error-500 hover:bg-error-600 text-white flex items-center justify-center transition-colors"
            title="Reject"
            aria-label="Reject call"
          >
            <PhoneOff className="w-7 h-7" />
          </button>
          <span className="text-xs text-white/60">Decline</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <button
            onClick={onAccept}
            className="w-16 h-16 rounded-full bg-success-500 hover:bg-success-600 text-white flex items-center justify-center transition-colors animate-pulse-dot"
            title="Accept"
            aria-label="Accept call"
          >
            {mode === 'video' ? <VideoIcon className="w-7 h-7" /> : <Phone className="w-7 h-7" />}
          </button>
          <span className="text-xs text-white/60">Accept</span>
        </div>
      </div>
    </div>
  )
}
