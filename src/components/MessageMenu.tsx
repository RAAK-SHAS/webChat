import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Reply, Copy, Pencil, Trash2, Plus } from 'lucide-react'
import EmojiPicker from './EmojiPicker'
import { cn } from '../lib/utils'

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🎉']
const POPOVER_WIDTH = 252

interface Props {
  /** Where the message bubble is on screen (used to place the desktop popover). */
  anchor: DOMRect | null
  /** true on touch screens: shows a bottom sheet instead of a popover. */
  sheet: boolean
  isOwn: boolean
  canCopy: boolean
  canEdit: boolean
  canDelete: boolean
  myReactions: Set<string>
  onClose: () => void
  onReact: (emoji: string) => void
  onReply: () => void
  onCopy: () => void
  onEdit: () => void
  onDelete: () => void
}

export default function MessageMenu({
  anchor, sheet, isOwn, canCopy, canEdit, canDelete, myReactions,
  onClose, onReact, onReply, onCopy, onEdit, onDelete,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [showAllEmoji, setShowAllEmoji] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  // The finger that long-pressed to open the sheet sends a click when it lifts. Ignore that one click;
  // any new touch / mouse press counts as a real interaction again.
  const ignoreFirstClick = useRef(true)
  useEffect(() => {
    const onDown = () => { ignoreFirstClick.current = false }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [])

  // Put keyboard focus inside the menu, and give it back when the menu closes.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    panelRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
    return () => previous?.focus?.({ preventScroll: true })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'Tab' && panelRef.current) {
        const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'))
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // Desktop popover: sit above the message if there's room, otherwise below; never leave the screen.
  useLayoutEffect(() => {
    if (sheet || !anchor || !panelRef.current) return
    const h = panelRef.current.offsetHeight
    const margin = 8
    let top = anchor.top - h - margin
    if (top < margin) top = anchor.bottom + margin
    top = Math.max(margin, Math.min(top, window.innerHeight - h - margin))
    let left = isOwn ? anchor.right - POPOVER_WIDTH : anchor.left
    left = Math.max(margin, Math.min(left, window.innerWidth - POPOVER_WIDTH - margin))
    setPos({ top, left })
  }, [sheet, anchor, isOwn, showAllEmoji])

  const rowClass = 'flex w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors hover:bg-white/10 focus-visible:bg-white/10 ' + (sheet ? 'h-12' : 'h-10')

  const content = (
    <>
      {sheet && <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />}

      {showAllEmoji ? (
        <div className="flex justify-center">
          <EmojiPicker onSelect={(e) => { onReact(e); onClose() }} onClose={() => setShowAllEmoji(false)} />
        </div>
      ) : (
        <>
          <div className="mb-1 flex items-center justify-between gap-1 px-1" role="group" aria-label="React to message">
            {QUICK_REACTIONS.map(emoji => (
              <button
                key={emoji}
                type="button"
                onClick={() => { onReact(emoji); onClose() }}
                aria-label={`React with ${emoji}`}
                aria-pressed={myReactions.has(emoji)}
                className={cn(
                  'grid place-items-center rounded-full text-xl transition-transform hover:scale-110 active:scale-95',
                  sheet ? 'h-11 w-11' : 'h-9 w-9',
                  myReactions.has(emoji) && 'bg-[var(--sel)] ring-1 ring-[var(--acc)]',
                )}
              >
                {emoji}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowAllEmoji(true)}
              aria-label="More reactions"
              className={cn('grid place-items-center rounded-full bg-white/10 text-gray-200 hover:bg-white/20', sheet ? 'h-11 w-11' : 'h-9 w-9')}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="my-2 h-px bg-white/10" aria-hidden="true" />

          <div role="menu" aria-label="Message actions" className="flex flex-col">
            <button type="button" role="menuitem" onClick={() => { onReply(); onClose() }} className={cn(rowClass, 'text-gray-100')}>
              <Reply className="h-5 w-5 text-[var(--acc)]" /> Reply
            </button>
            {canCopy && (
              <button type="button" role="menuitem" onClick={() => { onCopy(); onClose() }} className={cn(rowClass, 'text-gray-100')}>
                <Copy className="h-5 w-5 text-gray-400" /> Copy text
              </button>
            )}
            {canEdit && (
              <button type="button" role="menuitem" onClick={() => { onEdit(); onClose() }} className={cn(rowClass, 'text-gray-100')}>
                <Pencil className="h-5 w-5 text-gray-400" /> Edit
              </button>
            )}
            {canDelete && (
              <button type="button" role="menuitem" onClick={() => { onDelete(); onClose() }} className={cn(rowClass, 'text-error-400 hover:bg-error-500/10')}>
                <Trash2 className="h-5 w-5" /> Delete
              </button>
            )}
          </div>
        </>
      )}
    </>
  )

  return createPortal(
    <div
      className={cn('fixed inset-0 z-[70]', sheet && 'bg-black/55 backdrop-blur-sm animate-fade-in')}
      onClick={(e) => {
        if (ignoreFirstClick.current) { ignoreFirstClick.current = false; return }
        if (e.target === e.currentTarget) onClose()
      }}
      // a long-press also fires "contextmenu" on phones: ignore it there, or the sheet would close the moment it opens
      onContextMenu={(e) => { e.preventDefault(); if (!sheet) onClose() }}
    >
      {sheet ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Message options"
          className="modal absolute inset-x-0 bottom-0 rounded-t-3xl p-3 pb-[max(1rem,env(safe-area-inset-bottom))] animate-slide-up"
        >
          {content}
        </div>
      ) : (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Message options"
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: POPOVER_WIDTH, visibility: pos ? 'visible' : 'hidden' }}
          className="modal fixed rounded-2xl p-2 animate-scale-in"
        >
          {content}
        </div>
      )}
    </div>,
    document.body,
  )
}
