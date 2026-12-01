import { useState, useRef, useEffect } from 'react'
import { Reply, Pencil, Trash2, Smile, MoreVertical, Download, FileText, Check, CheckCheck, Clock, Phone, Video, PhoneMissed, Copy } from 'lucide-react'
import type { DeliveryStatus, Message, MessageReaction, Profile } from '../types'
import { cn, formatTime, formatFullTime } from '../lib/utils'
import Avatar from './Avatar'
import EmojiPicker from './EmojiPicker'

function formatCallDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

function renderCallMessage(message: Message) {
  let parsed: { mode?: string; outcome?: string; durationSeconds?: number } = {}
  try { parsed = JSON.parse(message.content || '{}') } catch { /* ignore */ }
  const mode = parsed.mode === 'video' ? 'video' : 'voice'
  const outcome = parsed.outcome || 'ended'
  const duration = parsed.durationSeconds ?? 0

  const icon = outcome === 'missed' ? <PhoneMissed className="w-4 h-4 text-error-500" />
    : mode === 'video' ? <Video className="w-4 h-4 text-primary-500" />
    : <Phone className="w-4 h-4 text-primary-500" />

  const label = outcome === 'missed'
    ? 'Missed call'
    : outcome === 'rejected'
      ? 'Call declined'
      : `${mode === 'video' ? 'Video' : 'Voice'} call · ${formatCallDuration(duration)}`

  return (
    <div className="flex items-center justify-center gap-1.5 py-1 text-xs text-gray-500 dark:text-gray-400">
      {icon}
      <span>{label}</span>
      <span className="text-gray-400 dark:text-gray-500">·</span>
      <span className="text-gray-400 dark:text-gray-500">{formatTime(message.created_at)}</span>
    </div>
  )
}

function HighlightedText({ text, highlight }: { text: string; highlight?: string }) {
  if (!highlight) return <>{text}</>
  const escaped = highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\interface Props {')
  const parts = text.split(new RegExp(`(${escaped})`, 'ig'))
  return (
    <>
      {parts.map((part, i) => part.toLowerCase() === highlight.toLowerCase()
        ? <mark key={i} className="bg-warning-200 dark:bg-warning-500/40 text-inherit rounded-sm px-0.5">{part}</mark>
        : <span key={i}>{part}</span>)}
    </>
  )
}

interface Props {
  message: Message
  sender?: Profile
  isOwn: boolean
  showAvatar: boolean
  reactions: MessageReaction[]
  replyTo?: Message | null
  deliveryStatus?: DeliveryStatus
  onReply: () => void
  onEdit: () => void
  onDelete: () => void
  onToggleReaction: (emoji: string) => void
  onImageClick: (url: string) => void
  highlight?: string
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🎉']

const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
}

export default function MessageBubble({
  message,
  sender,
  isOwn,
  showAvatar,
  reactions,
  replyTo,
  deliveryStatus,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onImageClick,
  highlight,
}: Props) {
  const [showMenu, setShowMenu] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showQuickReactions, setShowQuickReactions] = useState(false)
  const [showFullEmoji, setShowFullEmoji] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false)
        setShowQuickReactions(false)
        setShowFullEmoji(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  function handleCopy() {
    if (!message.content) return
    navigator.clipboard?.writeText(message.content).then(() => {
      setCopied(true)
      setShowMenu(false)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }

  if (message.type === 'call') {
    return renderCallMessage(message)
  }

  if (message.deleted_at) {
    return (
      <div className={cn('flex gap-2 max-w-3xl mx-auto px-2 py-0.5', isOwn ? 'flex-row-reverse' : 'flex-row')}>
        <div className={cn('w-8 shrink-0', !showAvatar && 'opacity-0')}>
          {showAvatar && sender && <Avatar profile={sender} size="sm" />}
        </div>
        <div className={cn('flex flex-col', isOwn ? 'items-end' : 'items-start')}>
          <div className="bg-gray-100 dark:bg-gray-800 rounded-2xl px-4 py-2 text-xs text-gray-400 dark:text-gray-500 italic">
            Message deleted
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={cn('flex gap-2 max-w-3xl mx-auto px-2 group', isOwn ? 'flex-row-reverse' : 'flex-row', showAvatar ? 'pt-2' : 'pt-0.5')}>
      <div className={cn('w-8 shrink-0', !showAvatar && 'opacity-0')}>
        {showAvatar && sender && <Avatar profile={sender} size="sm" />}
      </div>
      <div className={cn('flex flex-col max-w-[75%]', isOwn ? 'items-end' : 'items-start')}>
        {showAvatar && sender && (
          <span className={cn('text-xs font-medium text-gray-500 dark:text-gray-400 mb-0.5 px-1', isOwn && 'text-right')}>
            {isOwn ? 'You' : sender.display_name}
          </span>
        )}

        {/* Reply preview */}
        {replyTo && !replyTo.deleted_at && (
          <div className={cn('flex items-center gap-2 mb-0.5 px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-xs text-gray-500 dark:text-gray-400 max-w-full', isOwn ? 'flex-row-reverse' : '')}>
            <div className="w-0.5 h-4 bg-primary-400 rounded-full" />
            <span className="font-medium text-primary-600 dark:text-primary-400">
              {replyTo.sender_id === message.sender_id ? 'You' : sender?.display_name || 'Someone'}
            </span>
            <span className="truncate">
              {replyTo.type === 'image' ? 'Photo' : replyTo.type === 'file' ? replyTo.file_name || 'File' : replyTo.content}
            </span>
          </div>
        )}

        {/* Bubble */}
        <div className="relative">
          <div
            className={cn(
              'rounded-2xl px-3.5 py-2 text-sm transition-all',
              isOwn
                ? 'bg-primary-500 text-white rounded-br-md'
                : 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-md',
              message.type === 'image' && 'p-1',
            )}
          >
            {message.type === 'image' && message.file_url ? (
              <img
                src={message.file_url}
                alt={message.file_name || 'Image'}
                onClick={() => onImageClick(message.file_url!)}
                className="rounded-xl max-w-full max-h-80 cursor-pointer object-cover"
              />
            ) : message.type === 'file' && message.file_url ? (
              <a
                href={message.file_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 py-1"
              >
                <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center', isOwn ? 'bg-white/20' : 'bg-gray-100 dark:bg-gray-700')}>
                  <FileText className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm truncate">{message.file_name}</p>
                  <p className="text-xs opacity-70">Click to download</p>
                </div>
                <Download className="w-4 h-4 opacity-70" />
              </a>
            ) : (
              <p className="whitespace-pre-wrap break-words">
                <HighlightedText text={message.content || ''} highlight={message.type === 'text' ? highlight : undefined} />
              </p>
            )}
          </div>

          {/* Reactions display */}
          {reactions.length > 0 && (
            <div className={cn('flex flex-wrap gap-1 mt-1', isOwn ? 'justify-end' : 'justify-start')}>
              {reactions.reduce((acc, r) => {
                const existing = acc.find(a => a.emoji === r.emoji)
                if (existing) {
                  existing.count++
                  if (r.user_id === message.sender_id) existing.mine = true
                } else {
                  acc.push({ emoji: r.emoji, count: 1, mine: r.user_id === message.sender_id })
                }
                return acc
              }, [] as { emoji: string; count: number; mine: boolean }[]).map(r => (
                <button
                  key={r.emoji}
                  onClick={() => onToggleReaction(r.emoji)}
                  className={cn(
                    'flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs transition-all hover:scale-110',
                    r.mine ? 'bg-primary-100 dark:bg-primary-500/20 ring-1 ring-primary-300 dark:ring-primary-500/40' : 'bg-gray-100 dark:bg-gray-800'
                  )}
                >
                  <span>{r.emoji}</span>
                  {r.count > 1 && <span className="text-gray-500 dark:text-gray-400">{r.count}</span>}
                </button>
              ))}
            </div>
          )}

          {/* Hover actions */}
          <div className={cn('absolute top-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 z-10', isOwn ? '-left-20' : '-right-20')}>
            <div ref={menuRef} className="relative">
              <button
                onClick={() => { setShowMenu(!showMenu); setShowQuickReactions(!showQuickReactions); setShowFullEmoji(false) }}
                className="p-1.5 rounded-lg bg-white dark:bg-gray-800 shadow-md text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
              >
                <Smile className="w-4 h-4" />
              </button>

              {showQuickReactions && (
                <div className={cn('absolute top-full mt-1 flex gap-0.5 bg-white dark:bg-gray-800 rounded-xl shadow-lg p-1 z-20', isOwn ? 'right-0' : 'left-0')}>
                  {showFullEmoji ? (
                    <EmojiPicker
                      onSelect={(emoji) => { onToggleReaction(emoji); setShowMenu(false); setShowQuickReactions(false); setShowFullEmoji(false) }}
                      onClose={() => setShowFullEmoji(false)}
                    />
                  ) : (
                    <>
                      {QUICK_REACTIONS.map(emoji => (
                        <button
                          key={emoji}
                          onClick={() => { onToggleReaction(emoji); setShowMenu(false); setShowQuickReactions(false) }}
                          className="text-lg hover:scale-125 transition-transform p-0.5"
                        >
                          {emoji}
                        </button>
                      ))}
                      <button
                        onClick={() => setShowFullEmoji(true)}
                        className="p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            <button
              onClick={onReply}
              className="p-1.5 rounded-lg bg-white dark:bg-gray-800 shadow-md text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
            >
              <Reply className="w-4 h-4" />
            </button>
            <button
              onClick={handleCopy}
              className="p-1.5 rounded-lg bg-white dark:bg-gray-800 shadow-md text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
              title="Copy message"
            >
              {copied ? <Check className="w-4 h-4 text-success-600" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setShowMenu(!showMenu)}
              className="p-1.5 rounded-lg bg-white dark:bg-gray-800 shadow-md text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showMenu && (
              <div className={cn('absolute top-full mt-1 right-0 bg-white dark:bg-gray-800 rounded-xl shadow-lg py-1 min-w-[120px] z-20', isOwn ? 'right-0' : 'left-0')}>
                {isOwn && message.type === 'text' && (
                  <button
                    onClick={() => { onEdit(); setShowMenu(false) }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  >
                    <Pencil className="w-4 h-4" /> Edit
                  </button>
                )}
                {isOwn && (
                  <button
                    onClick={() => { onDelete(); setShowMenu(false) }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-error-600 dark:text-error-400 hover:bg-error-50 dark:hover:bg-error-500/10 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" /> Delete
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Timestamp */}
          <span className={cn('text-[10px] text-gray-400 dark:text-gray-500 mt-0.5 block', isOwn ? 'text-right' : 'text-left')} title={formatFullTime(message.created_at)}>
            {formatTime(message.created_at)}
            {message.edited_at && ' · edited'}
            {isOwn && deliveryStatus && (
              <span
                className="inline-flex ml-1 align-middle"
                title={DELIVERY_LABEL[deliveryStatus]}
                aria-label={DELIVERY_LABEL[deliveryStatus]}
              >
                {deliveryStatus === 'sending' && <Clock className="w-3 h-3 text-gray-400" />}
                {deliveryStatus === 'sent' && <Check className="w-3.5 h-3.5 text-gray-400" />}
                {deliveryStatus === 'delivered' && <CheckCheck className="w-3.5 h-3.5 text-gray-400" />}
                {deliveryStatus === 'read' && <CheckCheck className="w-3.5 h-3.5 text-primary-500" />}
              </span>
            )}
          </span>
        </div>
      </div>
    </div>
  )
}
