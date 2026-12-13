import { useState, useRef, useEffect } from 'react'
import { Reply, MoreHorizontal, Download, FileText, Check, CheckCheck, Clock, Phone, Video, PhoneMissed } from 'lucide-react'
import type { DeliveryStatus, Message, MessageReaction, Profile } from '../types'
import { cn, formatTime, formatFullTime, describeCall } from '../lib/utils'
import Avatar from './Avatar'
import MessageMenu from './MessageMenu'

function renderCallMessage(message: Message) {
  const { mode, outcome, label } = describeCall(message.content)

  const icon = outcome === 'missed' ? <PhoneMissed className="w-4 h-4 text-error-500" />
    : mode === 'video' ? <Video className="w-4 h-4 text-[var(--acc)]" />
    : <Phone className="w-4 h-4 text-[var(--acc)]" />

  return (
    <div className="flex justify-center py-1">
      <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--input)] px-3.5 py-1.5 text-xs text-[var(--muted)]">
        {icon}
        <span>{label}</span>
        <span className="opacity-60">·</span>
        <span className="opacity-80">{formatTime(message.created_at)}</span>
      </div>
    </div>
  )
}

function HighlightedText({ text, highlight, active }: { text: string; highlight?: string; active?: boolean }) {
  if (!highlight) return <>{text}</>
  const escaped = highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'ig'))
  return (
    <>
      {parts.map((part, i) => part.toLowerCase() === highlight.toLowerCase()
        ? <mark key={i} className={active ? 'bg-warning-400 text-gray-950 rounded-sm px-0.5' : 'bg-warning-200 dark:bg-warning-500/40 text-inherit rounded-sm px-0.5'}>{part}</mark>
        : <span key={i}>{part}</span>)}
    </>
  )
}

interface Props {
  message: Message
  sender?: Profile
  isOwn: boolean
  currentUserId: string
  showAvatar: boolean
  reactions: MessageReaction[]
  replyTo?: Message | null
  replySenderName?: string
  deliveryStatus?: DeliveryStatus
  onReply: () => void
  onEdit: () => void
  onDelete: () => void
  onToggleReaction: (emoji: string) => void
  onImageClick: (url: string) => void
  onJumpToReply?: () => void
  highlight?: string
  isActiveMatch?: boolean
}

const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
}

const SWIPE_ARM = 56      // how far you slide (px) before it counts as a reply
const SWIPE_MAX = 84
const LONG_PRESS_MS = 420

function buzz(ms: number) {
  try { navigator.vibrate?.(ms) } catch { /* not supported */ }
}

export default function MessageBubble({
  message,
  sender,
  isOwn,
  currentUserId,
  showAvatar,
  reactions,
  replyTo,
  replySenderName,
  deliveryStatus,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onImageClick,
  onJumpToReply,
  highlight,
  isActiveMatch,
}: Props) {
  const [menu, setMenu] = useState<{ rect: DOMRect | null; sheet: boolean } | null>(null)
  const [dx, setDx] = useState(0)
  const [armed, setArmed] = useState(false)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; active: boolean; armed: boolean } | null>(null)
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (pressTimer.current) clearTimeout(pressTimer.current) }, [])

  const myReactions = new Set(reactions.filter(r => r.user_id === currentUserId).map(r => r.emoji))

  function openMenu(sheet: boolean) {
    setMenu({ rect: bubbleRef.current?.getBoundingClientRect() ?? null, sheet })
  }

  function handleCopy() {
    if (message.content) navigator.clipboard?.writeText(message.content).catch(() => {})
  }

  function clearPress() {
    if (pressTimer.current) { clearTimeout(pressTimer.current); pressTimer.current = null }
  }

  // ---- touch: slide right to reply, press and hold for the menu ----
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' || !e.isPrimary) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false, armed: false }
    clearPress()
    pressTimer.current = setTimeout(() => {
      if (drag.current && !drag.current.active) {
        drag.current = null
        buzz(12)
        openMenu(true)
      }
    }, LONG_PRESS_MS)
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const mx = e.clientX - d.x
    const my = e.clientY - d.y
    if (!d.active) {
      if (mx > 10 && mx > Math.abs(my) * 1.4) {
        d.active = true
        clearPress()
        e.currentTarget.setPointerCapture(e.pointerId)
      } else {
        if (Math.abs(mx) > 8 || Math.abs(my) > 8) clearPress()
        return
      }
    }
    const resisted = mx > SWIPE_ARM ? SWIPE_ARM + (mx - SWIPE_ARM) * 0.3 : mx
    setDx(Math.max(0, Math.min(resisted, SWIPE_MAX)))
    const nowArmed = mx >= SWIPE_ARM
    if (nowArmed !== d.armed) {
      d.armed = nowArmed
      setArmed(nowArmed)
      if (nowArmed) buzz(8)
    }
  }

  function onPointerEnd(e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const d = drag.current
    clearPress()
    drag.current = null
    if (d?.active) {
      setDx(0)
      setArmed(false)
      if (!cancelled && d.armed) onReply()
    }
    void e
  }

  if (message.type === 'call') {
    return renderCallMessage(message)
  }

  if (message.deleted_at) {
    return (
      <div className={cn('flex gap-2 max-w-3xl mx-auto px-2 py-0.5', isOwn ? 'flex-row-reverse' : 'flex-row')}>
        <div className={cn('w-8 shrink-0', !showAvatar && 'opacity-0', isOwn && 'hidden')}>
          {showAvatar && sender && !isOwn && <Avatar profile={sender} size="sm" />}
        </div>
        <div className={cn('flex flex-col', isOwn ? 'items-end' : 'items-start')}>
          <div className="bg-gray-100 dark:bg-gray-800 rounded-2xl px-4 py-2 text-xs text-gray-400 dark:text-gray-400 italic">
            Message deleted
          </div>
        </div>
      </div>
    )
  }

  const progress = Math.min(dx / SWIPE_ARM, 1)
  const groupedReactions = reactions.reduce((acc, r) => {
    const existing = acc.find(a => a.emoji === r.emoji)
    if (existing) {
      existing.count++
      if (r.user_id === currentUserId) existing.mine = true
    } else {
      acc.push({ emoji: r.emoji, count: 1, mine: r.user_id === currentUserId })
    }
    return acc
  }, [] as { emoji: string; count: number; mine: boolean }[])

  return (
    <div className={cn('relative max-w-3xl mx-auto msg-row', showAvatar ? 'pt-2' : 'pt-0.5', isActiveMatch && 'msg-active')}>
      {/* the little reply arrow that appears while you slide */}
      <div
        aria-hidden="true"
        className={cn('pointer-events-none absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full transition-colors', armed ? 'bg-[var(--acc)] text-gray-950' : 'bg-white/10 text-gray-300')}
        style={{ opacity: progress, transform: `translateY(-50%) scale(${0.6 + 0.4 * progress})` }}
      >
        <Reply className="h-4 w-4" />
      </div>

      <div
        className={cn('flex gap-2 px-2 group', isOwn ? 'flex-row-reverse' : 'flex-row')}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : 'transform .22s ease' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => onPointerEnd(e, false)}
        onPointerCancel={(e) => onPointerEnd(e, true)}
        onContextMenu={(e) => { e.preventDefault(); if (!menu) openMenu(window.matchMedia('(pointer: coarse)').matches) }}
      >
        <div className={cn('w-8 shrink-0', !showAvatar && 'opacity-0', isOwn && 'hidden')}>
          {showAvatar && sender && !isOwn && <Avatar profile={sender} size="sm" />}
        </div>
        <div className={cn('flex flex-col max-w-[78%] sm:max-w-[75%]', isOwn ? 'items-end' : 'items-start')}>
          {showAvatar && sender && !isOwn && (
            <span className="text-xs font-medium text-gray-400 mb-0.5 px-1">{sender.display_name}</span>
          )}

          {/* Reply preview: tap to jump to the original message */}
          {replyTo && !replyTo.deleted_at && (
            <button
              type="button"
              onClick={onJumpToReply}
              aria-label={`Replying to ${replySenderName || 'someone'}. Go to original message`}
              className={cn('flex items-center gap-2 mb-0.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-gray-400 max-w-full text-left transition-colors')}
            >
              <span className="w-0.5 h-4 bg-[var(--acc)] rounded-full shrink-0" />
              <span className="font-medium text-[var(--acc)] shrink-0">{replySenderName || 'Someone'}</span>
              <span className="truncate">
                {replyTo.type === 'image' ? 'Photo' : replyTo.type === 'file' ? replyTo.file_name || 'File' : replyTo.content}
              </span>
            </button>
          )}

          {/* Bubble */}
          <div className="relative">
            <div
              ref={bubbleRef}
              className={cn(
                'px-3.5 py-2 text-sm transition-all msg-pressable',
                message.type === 'image'
                  ? 'bubble-img'
                  : isOwn
                    ? 'bubble-out'
                    : 'bubble-in text-gray-100',
              )}
            >
              {message.type === 'image' && message.file_url ? (
                <button type="button" onClick={() => onImageClick(message.file_url!)} aria-label={`View image${message.file_name ? ` ${message.file_name}` : ''} full size`} className="block">
                  <img
                    src={message.file_url}
                    alt={message.file_name || 'Image'}
                    draggable={false}
                    className="rounded-xl max-w-full max-h-80 object-cover"
                  />
                </button>
              ) : message.type === 'file' && message.file_url ? (
                <a
                  href={message.file_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 py-1"
                >
                  <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center', isOwn ? 'bg-white/20' : 'bg-white/10')}>
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{message.file_name}</p>
                    <p className="text-xs opacity-80">Download file</p>
                  </div>
                  <Download className="w-4 h-4 opacity-80" aria-hidden="true" />
                </a>
              ) : (
                <p className="whitespace-pre-wrap break-words">
                  <HighlightedText text={message.content || ''} highlight={message.type === 'text' ? highlight : undefined} active={isActiveMatch} />
                </p>
              )}
            </div>

            {/* Desktop only: a small toolbar that appears over the message corner on hover / keyboard focus */}
            <div
              className={cn(
                'msg-toolbar absolute top-1 z-10 flex items-center gap-0.5 rounded-full modal p-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100',
                isOwn ? 'right-full mr-1.5' : 'left-full ml-1.5',
              )}
            >
              <button
                type="button"
                onClick={onReply}
                aria-label="Reply"
                title="Reply"
                className="grid h-8 w-8 place-items-center rounded-full text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Reply className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => openMenu(false)}
                aria-label="More actions and reactions"
                aria-haspopup="dialog"
                title="More"
                className="grid h-8 w-8 place-items-center rounded-full text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </div>

            {/* Reactions */}
            {groupedReactions.length > 0 && (
              <div className={cn('flex flex-wrap gap-1 mt-1', isOwn ? 'justify-end' : 'justify-start')}>
                {groupedReactions.map(r => (
                  <button
                    key={r.emoji}
                    type="button"
                    onClick={() => onToggleReaction(r.emoji)}
                    aria-pressed={r.mine}
                    aria-label={`${r.emoji} ${r.count} ${r.count === 1 ? 'reaction' : 'reactions'}${r.mine ? ', including yours' : ''}. Tap to ${r.mine ? 'remove' : 'add'} yours`}
                    className={cn(
                      'flex min-h-[28px] items-center gap-1 rounded-full px-2 py-0.5 text-xs transition-all hover:scale-105',
                      r.mine ? 'bg-[var(--sel)] ring-1 ring-[var(--acc)]' : 'bg-white/10',
                    )}
                  >
                    <span aria-hidden="true">{r.emoji}</span>
                    {r.count > 1 && <span className="text-gray-300">{r.count}</span>}
                  </button>
                ))}
              </div>
            )}

            {/* Timestamp */}
            <span className={cn('text-[11px] text-gray-400 mt-0.5 block', isOwn ? 'text-right' : 'text-left')} title={formatFullTime(message.created_at)}>
              {formatTime(message.created_at)}
              {message.edited_at && ' · edited'}
              {isOwn && deliveryStatus && (
                <span
                  className="inline-flex ml-1 align-middle"
                  title={DELIVERY_LABEL[deliveryStatus]}
                  role="img"
                  aria-label={DELIVERY_LABEL[deliveryStatus]}
                >
                  {deliveryStatus === 'sending' && <Clock className="w-3 h-3 text-gray-400" />}
                  {deliveryStatus === 'sent' && <Check className="w-3.5 h-3.5 text-gray-400" />}
                  {deliveryStatus === 'delivered' && <CheckCheck className="w-3.5 h-3.5 text-gray-400" />}
                  {deliveryStatus === 'read' && <CheckCheck className="w-3.5 h-3.5 text-[var(--acc)]" />}
                </span>
              )}
            </span>
          </div>
        </div>
      </div>

      {menu && (
        <MessageMenu
          anchor={menu.rect}
          sheet={menu.sheet}
          isOwn={isOwn}
          canCopy={!!message.content && message.type === 'text'}
          canEdit={isOwn && message.type === 'text'}
          canDelete={isOwn}
          myReactions={myReactions}
          onClose={() => setMenu(null)}
          onReact={onToggleReaction}
          onReply={onReply}
          onCopy={handleCopy}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      )}
    </div>
  )
}
