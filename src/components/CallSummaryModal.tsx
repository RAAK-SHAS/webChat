import { useEffect } from 'react'
import { PhoneOff, Phone, Video, RotateCcw } from 'lucide-react'
import type { CallSummary } from '../hooks/useCalls'
import { cn, formatCallDuration } from '../lib/utils'

interface Props {
  summary: CallSummary
  onClose: () => void
  onCallBack: () => void
}

export default function CallSummaryModal({ summary, onClose, onCallBack }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const ended = summary.outcome === 'ended'
  const canCallBack = !!summary.conversationId
  const Icon = !ended ? PhoneOff : summary.mode === 'video' ? Video : Phone
  const title = ended
    ? `${summary.mode === 'video' ? 'Video' : 'Voice'} call ended`
    : summary.outcome === 'missed' ? 'Missed call' : 'Call declined'
  const text = ended
    ? `Duration: ${formatCallDuration(summary.durationSeconds)}`
    : summary.peer?.display_name
      ? `${summary.peer.display_name} ${summary.outcome === 'missed' ? 'did not answer' : 'declined the call'}`
      : summary.outcome === 'missed' ? 'The call was not answered' : 'The call was declined'

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"
    >
      <div role="dialog" aria-labelledby="call-summary-title" className="modal w-full max-w-sm rounded-3xl p-6 text-center animate-scale-in">
        <div className={cn('mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl border border-[var(--border)]', ended ? 'bg-[var(--sel)]' : 'bg-error-500/10')}>
          <Icon className={cn('h-8 w-8', ended ? 'text-[var(--acc)]' : 'text-error-400')} />
        </div>
        <h3 id="call-summary-title" className="mb-1 text-lg font-semibold text-white">{title}</h3>
        <p className="mb-6 text-sm text-gray-400">{text}</p>
        <div className="flex justify-center gap-2">
          {canCallBack && (
            <button onClick={onCallBack} className="btn-primary inline-flex items-center gap-2 px-5 text-sm">
              <RotateCcw className="h-4 w-4" />
              Call back
            </button>
          )}
          <button onClick={onClose} className="min-h-[48px] rounded-2xl border border-[var(--border)] bg-white/5 px-5 text-sm font-medium text-gray-200 transition-colors hover:bg-white/10">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
