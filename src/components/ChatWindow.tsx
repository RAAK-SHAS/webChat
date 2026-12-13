import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { ArrowLeft, Phone, Video, Send, Paperclip, Smile, X, Image as ImageIcon, ArrowDown, Search, ChevronUp, ChevronDown, Plus, Loader2 } from 'lucide-react'
import type { CallMode, ConversationWithDetails, DeliveryStatus, Message, MessageReaction, Profile } from '../types'
import { useAuth } from '../context/AuthContext'
import { useTypingIndicator } from '../hooks/useRealtime'
import { usePinToVisualBottom } from '../hooks/usePinToVisualBottom'
import { cn, formatLastSeen } from '../lib/utils'
import { supabase } from '../lib/supabase'
import Avatar from './Avatar'
import MessageBubble from './MessageBubble'
import EmojiPicker from './EmojiPicker'
import ImageViewer from './ImageViewer'

const MAX_INPUT_HEIGHT = 120

interface Props {
  conversation: ConversationWithDetails
  messages: Message[]
  reactions: MessageReaction[]
  members: Profile[]
  currentUserId: string
  onSendMessage: (content: string, type?: 'text' | 'image' | 'file', fileUrl?: string, fileName?: string, replyTo?: string | null) => void
  onEditMessage: (msgId: string, newContent: string) => void
  onDeleteMessage: (msgId: string) => void
  onToggleReaction: (msgId: string, emoji: string) => void
  onBack: () => void
  loading: boolean
  isOnline: (userId: string) => boolean
  sendMessageError?: string | null
  onDismissSendError?: () => void
  readStates?: Map<string, string>
  memberReadStates?: Map<string, string>
  memberDeliveredStates?: Map<string, string>
  onStartCall: (mode: CallMode) => void
}

function formatDateLabel(iso: string): string {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

export default function ChatWindow({
  conversation,
  messages,
  reactions,
  members,
  currentUserId,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onBack,
  loading,
  isOnline,
  sendMessageError,
  onDismissSendError,
  readStates,
  memberReadStates,
  memberDeliveredStates,
  onStartCall,
}: Props) {
  const { profile } = useAuth()
  const { typingUsers, sendTyping } = useTypingIndicator(conversation.id)
  const [input, setInput] = useState('')
  const [showEmoji, setShowEmoji] = useState(false)
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [editingMessage, setEditingMessage] = useState<Message | null>(null)
  const [viewerImage, setViewerImage] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [showScrollBtn, setShowScrollBtn] = useState(false)
  const [unseenCount, setUnseenCount] = useState(0)
  const [showCallModal, setShowCallModal] = useState<null | 'voice' | 'video'>(null)
  const [search, setSearch] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [matchIdx, setMatchIdx] = useState(0)
  const [attachOpen, setAttachOpen] = useState(false)
  const [attachError, setAttachError] = useState<string | null>(null)
  const attachRef = useRef<HTMLDivElement>(null)
  const jumpedForRef = useRef<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLDivElement>(null)
  usePinToVisualBottom(composerRef)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isAtBottomRef = useRef(true)
  const lastMessageCountRef = useRef(0)

  const otherMembers = members.filter(m => m.id !== currentUserId)
  const displayName = conversation.title || otherMembers.map(m => m.display_name).join(', ') || 'Unknown'
  const avatarProfile = otherMembers[0] || members[0]
  const anyOnline = otherMembers.some(m => isOnline(m.id))

  const typingProfiles = otherMembers.filter(m => typingUsers.has(m.id))

  // Read receipt: a message is read when all other members' last_read_at is after the message
  function isMessageRead(msg: Message): boolean {
    if (!memberReadStates || otherMembers.length === 0) return false
    const msgTime = new Date(msg.created_at).getTime()
    return otherMembers.every(m => {
      const lr = memberReadStates.get(m.id)
      return lr && new Date(lr).getTime() >= msgTime
    })
  }

  function isMessageDelivered(msg: Message): boolean {
    if (!memberDeliveredStates || otherMembers.length === 0) return false
    const msgTime = new Date(msg.created_at).getTime()
    return otherMembers.every(m => {
      const ld = memberDeliveredStates.get(m.id)
      return !!ld && new Date(ld).getTime() >= msgTime
    })
  }

  function getDeliveryStatus(msg: Message): DeliveryStatus {
    if (msg.id.startsWith('temp-')) return 'sending'
    if (isMessageRead(msg)) return 'read'
    if (isMessageDelivered(msg)) return 'delivered'
    return 'sent'
  }

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = messagesContainerRef.current
    if (el) el.scrollTop = el.scrollHeight
    else messagesEndRef.current?.scrollIntoView({ behavior })
  }, [])

  // When the conversation changes, reset state and force-jump to bottom once messages render
  useEffect(() => {
    isAtBottomRef.current = true
    setShowScrollBtn(false)
    setUnseenCount(0)
  }, [conversation.id])

  // Jump to the newest message once, when a conversation opens. (It used to run on every new message,
  // which yanked you to the bottom while you were reading older ones.)
  useEffect(() => {
    if (loading || messages.length === 0) return
    if (jumpedForRef.current === conversation.id) return
    jumpedForRef.current = conversation.id
    isAtBottomRef.current = true
    // Run after paint so layout is complete
    requestAnimationFrame(() => scrollToBottom('auto'))
    requestAnimationFrame(() => scrollToBottom('auto'))
    setTimeout(() => scrollToBottom('auto'), 50)
  }, [conversation.id, loading, messages.length, scrollToBottom])

  // close the + menu on outside tap / Escape
  useEffect(() => {
    if (!attachOpen) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (attachRef.current && !attachRef.current.contains(e.target as Node)) setAttachOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAttachOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [attachOpen])

  // Auto-scroll on new messages only when already near bottom
  useEffect(() => {
    if (isAtBottomRef.current && messages.length > 0 && !loading) {
      const raf = requestAnimationFrame(() => scrollToBottom('smooth'))
      return () => cancelAnimationFrame(raf)
    }
  }, [messages, loading, scrollToBottom])

  function handleScroll() {
    const el = messagesContainerRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const atBottom = distance < 80
    isAtBottomRef.current = atBottom
    setShowScrollBtn(!atBottom)
    if (atBottom) setUnseenCount(0)
  }

  useEffect(() => {
    const added = messages.length - lastMessageCountRef.current
    lastMessageCountRef.current = messages.length
    if (isAtBottomRef.current || added <= 0) return
    setUnseenCount(count => count + added)
  }, [messages.length])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_HEIGHT)}px`
  }, [input])

  // Cancel typing when switching conversations
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    }
  }, [conversation.id])

  function handleInput(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInput(e.target.value)
    if (editingMessage) return
    sendTyping(true)
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(() => sendTyping(false), 2000)
  }

  function handleSend() {
    const text = input.trim()
    if (!text) return
    if (editingMessage) {
      onEditMessage(editingMessage.id, text)
      setEditingMessage(null)
    } else {
      onSendMessage(text, 'text', undefined, undefined, replyTo?.id || null)
      setReplyTo(null)
    }
    setInput('')
    sendTyping(false)
    isAtBottomRef.current = true
    inputRef.current?.focus()
    requestAnimationFrame(() => scrollToBottom('smooth'))
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) {
      e.preventDefault()
      handleSend()
    }
    if (e.key === 'Escape') {
      if (editingMessage) { setEditingMessage(null); setInput('') }
      else if (replyTo) setReplyTo(null)
    }
  }

  function handleReply(msg: Message) {
    setReplyTo(msg)
    setEditingMessage(null)
    // focus right away (inside the tap/swipe) so phones open the keyboard
    inputRef.current?.focus({ preventScroll: true })
  }

  function handleEdit(msg: Message) {
    setEditingMessage(msg)
    setInput(msg.content || '')
    setReplyTo(null)
    const el = inputRef.current
    if (el) {
      el.focus({ preventScroll: true })
      const end = (msg.content || '').length
      setTimeout(() => el.setSelectionRange(end, end), 0)
    }
  }

  async function handleFileUpload(file: File, isImage: boolean) {
    if (!profile) return
    setUploading(true)
    setAttachError(null)
    const ext = file.name.split('.').pop()
    const fileName = `${profile.id}/${Date.now()}.${ext}`
    const { error: uploadError } = await supabase.storage
      .from('chat-media')
      .upload(fileName, file)

    if (uploadError) {
      console.error('Upload error:', uploadError)
      setAttachError('Could not upload that file. Check your connection and try again.')
      setUploading(false)
      return
    }

    const { data: { publicUrl } } = supabase.storage
      .from('chat-media')
      .getPublicUrl(fileName)

    onSendMessage(
      isImage ? '' : file.name,
      isImage ? 'image' : 'file',
      publicUrl,
      file.name,
      replyTo?.id || null,
    )
    setReplyTo(null)
    setUploading(false)
  }

  function onFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) handleFileUpload(file, false)
    e.target.value = ''
  }

  function onImageInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) handleFileUpload(file, true)
    e.target.value = ''
  }

  function handleEmojiSelect(emoji: string) {
    setInput(prev => prev + emoji)
    setShowEmoji(false)
    inputRef.current?.focus({ preventScroll: true })
  }

  const replyToMessage = useMemo(() => {
    if (!replyTo) return null
    return messages.find(m => m.id === replyTo.id) || null
  }, [replyTo, messages])

  const query = search.trim().toLowerCase()
  const matchList = useMemo(() => {
    if (!query) return [] as string[]
    return messages.filter(m => m.type !== 'call' && !m.deleted_at && m.content?.toLowerCase().includes(query)).map(m => m.id)
  }, [query, messages])
  const matchedIds = useMemo(() => (query ? new Set(matchList) : null), [query, matchList])
  const activeMatchIdx = matchList.length ? Math.min(matchIdx, matchList.length - 1) : -1
  const activeMatchId = activeMatchIdx >= 0 ? matchList[activeMatchIdx] : null

  // a new search starts at the newest match
  useEffect(() => { setMatchIdx(Math.max(matchList.length - 1, 0)) }, [query]) // eslint-disable-line react-hooks/exhaustive-deps

  const jumpToMessage = useCallback((id: string, flash = false) => {
    const el = messagesContainerRef.current?.querySelector<HTMLElement>(`[data-msg-id="${id}"]`)
    if (!el) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
    if (flash) {
      el.classList.remove('msg-flash')
      void el.offsetWidth
      el.classList.add('msg-flash')
      setTimeout(() => el.classList.remove('msg-flash'), 1800)
    }
  }, [])

  // scroll to whichever match is selected
  useEffect(() => {
    if (showSearch && activeMatchId) jumpToMessage(activeMatchId)
  }, [activeMatchId, showSearch, jumpToMessage])

  function stepMatch(dir: 1 | -1) {
    if (matchList.length === 0) return
    setMatchIdx((activeMatchIdx + dir + matchList.length) % matchList.length)
  }

  function closeSearch() {
    setSearch('')
    setShowSearch(false)
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') { e.preventDefault(); stepMatch(e.shiftKey ? 1 : -1) }
    if (e.key === 'Escape') closeSearch()
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] border-b border-gray-200 dark:border-gray-800 bar shrink-0">
        <button
          onClick={onBack}
          className="grid h-11 w-11 -ml-2 shrink-0 place-items-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white transition-colors"
          title="Back to conversations"
          aria-label="Back to conversations"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        {avatarProfile && (
          <Avatar profile={avatarProfile} online={anyOnline} />
        )}
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-sm text-gray-900 dark:text-white truncate font-display">{displayName}</h2>
          {typingProfiles.length > 0 ? (
            <p className="text-xs text-primary-600 dark:text-primary-400 flex items-center gap-1">
              typing
              <span className="flex gap-0.5">
                <span className="typing-dot w-1 h-1 rounded-full bg-current" />
                <span className="typing-dot w-1 h-1 rounded-full bg-current" />
                <span className="typing-dot w-1 h-1 rounded-full bg-current" />
              </span>
            </p>
          ) : (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {anyOnline ? (
                <span className="text-success-600 dark:text-success-400">online</span>
              ) : avatarProfile ? (
                `last seen ${formatLastSeen(avatarProfile.last_seen)}`
              ) : (
                `${members.length} members`
              )}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => { if (showSearch) closeSearch(); else setShowSearch(true) }}
            className={cn('grid h-11 w-11 place-items-center rounded-full transition-colors', showSearch ? 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-500/10' : 'text-gray-500 hover:text-primary-600 dark:text-gray-400 dark:hover:text-primary-400 hover:bg-gray-100 dark:hover:bg-gray-800')}
            title="Search in conversation"
            aria-label="Search in conversation"
            aria-expanded={showSearch}
          >
            <Search className="w-5 h-5" />
          </button>
          <button
            onClick={() => setShowCallModal('voice')}
            className="grid h-11 w-11 place-items-center rounded-full text-gray-400 hover:text-primary-400 hover:bg-white/10 transition-colors"
            title="Voice call"
            aria-label="Start a voice call"
          >
            <Phone className="w-5 h-5" />
          </button>
          <button
            onClick={() => setShowCallModal('video')}
            className="grid h-11 w-11 place-items-center rounded-full text-gray-400 hover:text-primary-400 hover:bg-white/10 transition-colors"
            title="Video call"
            aria-label="Start a video call"
          >
            <Video className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Search bar */}
      {showSearch && (
        <div role="search" className="px-3 sm:px-4 py-2 border-b border-gray-200 dark:border-gray-800 bar shrink-0 animate-slide-up">
          <div className="flex items-center gap-1 max-w-3xl mx-auto">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search in this conversation"
                aria-label="Search in this conversation"
                autoFocus
                className="field h-11 w-full pl-9 pr-3 text-sm"
              />
            </div>
            <p aria-live="polite" className="min-w-[4.25rem] shrink-0 text-center text-xs tabular-nums text-gray-400">
              {query ? (matchList.length ? `${activeMatchIdx + 1} of ${matchList.length}` : 'No results') : ''}
            </p>
            <button
              type="button"
              onClick={() => stepMatch(-1)}
              disabled={matchList.length < 2}
              aria-label="Previous match (older)"
              title="Previous match (older)"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-gray-300 hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronUp className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => stepMatch(1)}
              disabled={matchList.length < 2}
              aria-label="Next match (newer)"
              title="Next match (newer)"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-gray-300 hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronDown className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={closeSearch}
              aria-label="Close search"
              title="Close search"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Messages */}
      <div ref={messagesContainerRef} onScroll={handleScroll} role="log" aria-live="polite" aria-relevant="additions" aria-label="Messages" tabIndex={0} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain scrollbar-thin px-3 sm:px-4 py-4 relative focus-visible:outline-offset-[-2px]">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-3">
              <Send className="w-8 h-8 text-gray-400" />
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">No messages yet. Say hello!</p>
          </div>
        ) : (
          <div className="space-y-1 max-w-3xl mx-auto">
            {messages.map((msg, idx) => {
              const prevMsg = messages[idx - 1]
              // both people's apps record the same call, so hide an identical call line that follows within a minute
              if (msg.type === 'call' && prevMsg?.type === 'call' && prevMsg.content === msg.content &&
                  Math.abs(new Date(msg.created_at).getTime() - new Date(prevMsg.created_at).getTime()) < 60000) return null
              const showAvatar = !prevMsg || prevMsg.sender_id !== msg.sender_id ||
                (new Date(msg.created_at).getTime() - new Date(prevMsg.created_at).getTime() > 60000)
              const msgReactions = reactions.filter(r => r.message_id === msg.id)
              const sender = members.find(m => m.id === msg.sender_id)
              const replyMsg = msg.reply_to ? messages.find(m => m.id === msg.reply_to) : null
              const showDateDivider = !prevMsg || new Date(prevMsg.created_at).toDateString() !== new Date(msg.created_at).toDateString()
              const dateLabel = formatDateLabel(msg.created_at)

              return (
                <div key={msg.id} data-msg-id={msg.id}>
                  {showDateDivider && (
                    <div className="flex items-center justify-center my-3">
                      <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 rounded-full px-3 py-1">
                        {dateLabel}
                      </span>
                    </div>
                  )}
                  <MessageBubble
                    message={msg}
                    sender={sender}
                    isOwn={msg.sender_id === currentUserId}
                    currentUserId={currentUserId}
                    replySenderName={replyMsg ? (replyMsg.sender_id === currentUserId ? 'You' : members.find(m => m.id === replyMsg.sender_id)?.display_name || 'Someone') : undefined}
                    showAvatar={showAvatar}
                    reactions={msgReactions}
                    replyTo={replyMsg}
                    deliveryStatus={getDeliveryStatus(msg)}
                    onReply={() => handleReply(msg)}
                    onEdit={() => handleEdit(msg)}
                    onDelete={() => onDeleteMessage(msg.id)}
                    onToggleReaction={(emoji) => onToggleReaction(msg.id, emoji)}
                    onImageClick={(url) => setViewerImage(url)}
                    highlight={matchedIds?.has(msg.id) ? search.trim() : undefined}
                    isActiveMatch={msg.id === activeMatchId}
                    onJumpToReply={replyMsg ? () => jumpToMessage(replyMsg.id, true) : undefined}
                  />
                </div>
              )
            })}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Reply / Edit banner */}
      {(replyToMessage || editingMessage) && (
        <div className="px-4 py-2 border-t border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-900 flex items-center gap-2 animate-slide-up">
          <div className="w-1 h-8 bg-primary-500 rounded-full shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-primary-600 dark:text-primary-400">
              {editingMessage ? 'Editing message' : 'Replying to'}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
              {editingMessage?.content || replyToMessage?.content || (replyToMessage?.type === 'image' ? 'Photo' : 'File')}
            </p>
          </div>
          <button
            onClick={() => { if (editingMessage) setInput(''); setReplyTo(null); setEditingMessage(null) }}
            aria-label={editingMessage ? 'Cancel editing' : 'Cancel reply'}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Send / upload error banner */}
      {(attachError || sendMessageError) && (
        <div role="alert" className="px-4 py-2 bg-error-500/10 border-t border-error-500/20 flex items-center gap-2 animate-slide-up">
          <p className="flex-1 text-sm text-error-400">{attachError || sendMessageError}</p>
          <button
            type="button"
            onClick={() => { setAttachError(null); onDismissSendError?.() }}
            aria-label="Dismiss error"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-error-400 hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Input */}
      <div ref={composerRef} className="px-3 sm:px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-gray-200 dark:border-gray-800 bar shrink-0 relative">
        {showScrollBtn && (
          <button
            type="button"
            onClick={() => { isAtBottomRef.current = true; setUnseenCount(0); setShowScrollBtn(false); scrollToBottom('smooth') }}
            className="absolute left-1/2 -translate-x-1/2 bottom-full mb-3 z-30 flex items-center gap-1.5 rounded-full shine text-sm font-medium px-3.5 py-2.5 animate-slide-up"
            aria-label={unseenCount > 0 ? `${unseenCount} new messages, scroll to latest` : 'Scroll to latest messages'}
          >
            <ArrowDown className="w-4 h-4" />
            {unseenCount > 0 ? `${unseenCount} new` : 'Latest'}
          </button>
        )}
        {showEmoji && (
          <div className="absolute bottom-full right-3 sm:right-4 mb-2 z-50">
            <EmojiPicker onSelect={handleEmojiSelect} onClose={() => setShowEmoji(false)} />
          </div>
        )}
        <input ref={fileInputRef} type="file" onChange={onFileInputChange} className="hidden" tabIndex={-1} aria-hidden="true" />
        <input ref={imageInputRef} type="file" accept="image/*" onChange={onImageInputChange} className="hidden" tabIndex={-1} aria-hidden="true" />
        <p id="composer-hint" className="sr-only">On a computer, press Enter to send, or Shift and Enter for a new line.</p>
        <div role="status" aria-live="polite" className="sr-only">{uploading ? 'Uploading file' : ''}</div>

        <div className="flex items-end gap-2 max-w-3xl mx-auto">
          {/* + opens Photo / File */}
          <div ref={attachRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setAttachOpen(o => !o)}
              disabled={uploading}
              aria-label={attachOpen ? 'Close attachment menu' : 'Attach a photo or file'}
              aria-haspopup="menu"
              aria-expanded={attachOpen}
              className="grid h-11 w-11 place-items-center rounded-full border border-[var(--border)] bg-[var(--input)] text-gray-300 transition-colors hover:text-white disabled:opacity-60"
            >
              {uploading
                ? <Loader2 className="h-5 w-5 animate-spin" />
                : <Plus className={cn('h-5 w-5 transition-transform duration-200', attachOpen && 'rotate-45')} />}
            </button>
            {attachOpen && (
              <div role="menu" aria-label="Attach" className="modal absolute bottom-full left-0 mb-2 w-56 rounded-2xl p-1.5 animate-scale-in">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setAttachOpen(false); imageInputRef.current?.click() }}
                  className="flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-gray-100 transition-colors hover:bg-white/10"
                >
                  <ImageIcon className="h-5 w-5 text-[var(--acc)]" /> Photo / Image
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setAttachOpen(false); fileInputRef.current?.click() }}
                  className="flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-gray-100 transition-colors hover:bg-white/10"
                >
                  <Paperclip className="h-5 w-5 text-[var(--acc)]" /> File / Document
                </button>
              </div>
            )}
          </div>

          {/* the text box, with the emoji button inside it */}
          <div className="relative min-w-0 flex-1">
            <textarea
              ref={inputRef}
              rows={1}
              enterKeyHint="send"
              value={input}
              onChange={handleInput}
              onKeyDown={handleKeyDown}
              placeholder={uploading ? 'Uploading...' : 'Write something...'}
              aria-label="Message"
              aria-describedby="composer-hint"
              className="block w-full resize-none overflow-y-auto scrollbar-thin bg-[var(--input)] border border-[var(--border)] rounded-[22px] pl-4 pr-12 py-3 text-sm leading-5 text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--acc)] focus:ring-4 focus:ring-primary-500/20 transition-all"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setShowEmoji(v => !v)}
              aria-label="Add emoji"
              aria-expanded={showEmoji}
              className="absolute bottom-0.5 right-1 grid h-10 w-10 place-items-center rounded-full text-gray-400 transition-colors hover:text-[var(--acc)]"
            >
              <Smile className="h-5 w-5" />
            </button>
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => e.preventDefault()}
            onClick={handleSend}
            aria-label={editingMessage ? 'Save edited message' : 'Send message'}
            disabled={!input.trim() || uploading}
            className="btn-primary grid h-11 w-11 shrink-0 place-items-center rounded-full p-0 min-h-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send className="h-5 w-5" />
          </button>
        </div>
      </div>

      {viewerImage && (
        <ImageViewer url={viewerImage} onClose={() => setViewerImage(null)} />
      )}

      {showCallModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setShowCallModal(null)}>
          <div
            className="modal rounded-3xl max-w-sm w-full p-6 text-center animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-16 h-16 rounded-2xl bg-primary-500/10 flex items-center justify-center mx-auto mb-4">
              {showCallModal === 'video' ? <Video className="w-8 h-8 text-primary-600 dark:text-primary-400" /> : <Phone className="w-8 h-8 text-primary-600 dark:text-primary-400" />}
            </div>
            <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-1">
              Start {showCallModal === 'video' ? 'video' : 'voice'} call
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
              {showCallModal === 'video' ? 'Start a video call with ' : 'Start a voice call with '}{displayName}? Your browser will ask for {showCallModal === 'video' ? 'camera and microphone' : 'microphone'} access.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowCallModal(null)}
                className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-medium rounded-xl px-4 py-2.5 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { onStartCall(showCallModal); setShowCallModal(null) }}
                className="flex-1 btn-primary font-medium rounded-xl px-4"
              >
                Call
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
