import { useState, useMemo } from 'react'
import { Search, Plus, MessageSquare } from 'lucide-react'
import type { ConversationWithDetails } from '../types'
import { cn, formatTime } from '../lib/utils'
import Avatar from './Avatar'

interface Props {
  conversations: ConversationWithDetails[]
  selectedId: string | null
  onSelect: (id: string) => void
  onNewConversation: () => void
  currentUserId: string
  isOnline: (userId: string) => boolean
  readStates: Map<string, string>
}

export default function ConversationList({
  conversations,
  selectedId,
  onSelect,
  onNewConversation,
  currentUserId,
  isOnline,
  readStates,
}: Props) {
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    if (!search.trim()) return conversations
    const q = search.toLowerCase()
    return conversations.filter(c => {
      const otherMembers = c.members?.filter(m => m.id !== currentUserId) || []
      const name = c.title || otherMembers.map(m => m.display_name).join(', ')
      return name.toLowerCase().includes(q)
    })
  }, [conversations, search, currentUserId])

  function getConvName(conv: ConversationWithDetails): string {
    if (conv.title) return conv.title
    const others = conv.members?.filter(m => m.id !== currentUserId) || []
    return others.map(m => m.display_name).join(', ') || 'Unknown'
  }

  function getConvAvatar(conv: ConversationWithDetails) {
    const others = conv.members?.filter(m => m.id !== currentUserId) || []
    return others[0] || conv.members?.[0]
  }

  function getLastMessagePreview(conv: ConversationWithDetails): string {
    const msg = conv.last_message
    if (!msg || msg.deleted_at) return ''
    if (msg.type === 'image') return 'Photo'
    if (msg.type === 'file') return msg.file_name || 'File'
    return msg.content || ''
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Search */}
      <div className="p-3 border-b border-gray-200 dark:border-gray-800">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full bg-gray-100 dark:bg-gray-800 rounded-xl pl-9 pr-4 py-2.5 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all"
          />
        </div>
        <button
          onClick={onNewConversation}
          className="w-full mt-2 flex items-center justify-center gap-2 bg-primary-500 hover:bg-primary-600 text-white text-sm font-medium rounded-xl py-2.5 transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Conversation
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full px-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-3">
              <MessageSquare className="w-7 h-7 text-gray-400" />
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {search ? 'No conversations found' : 'No conversations yet'}
            </p>
          </div>
        ) : (
          <div className="py-1">
            {filtered.map(conv => {
              const avatarProfile = getConvAvatar(conv)
              const isOnlineStatus = avatarProfile ? isOnline(avatarProfile.id) : false
              const lastReadAt = readStates.get(conv.id)
              const hasUnread = conv.last_message && (!lastReadAt || new Date(conv.last_message.created_at) > new Date(lastReadAt)) && conv.last_message.sender_id !== currentUserId
              return (
                <button
                  key={conv.id}
                  onClick={() => onSelect(conv.id)}
                  className={cn(
                    'relative w-full flex items-center gap-3 px-3 py-3 hover:bg-gray-100 dark:hover:bg-gray-800/50 active:bg-gray-200/70 dark:active:bg-gray-800 transition-colors text-left rounded-xl mx-1',
                    selectedId === conv.id && 'bg-primary-50 dark:bg-primary-500/10 hover:bg-primary-50 dark:hover:bg-primary-500/10',
                  )}
                >
                  {avatarProfile ? (
                    <div className="relative">
                      <Avatar profile={avatarProfile} online={isOnlineStatus} />
                      {hasUnread && (
                        <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary-500 border-2 border-white dark:border-gray-900" />
                      )}
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-gray-300 dark:bg-gray-700" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className={cn('font-medium text-sm truncate', hasUnread ? 'text-gray-900 dark:text-white' : 'text-gray-700 dark:text-gray-300')}>
                        {getConvName(conv)}
                      </p>
                      {conv.last_message && (
                        <span className={cn('text-xs shrink-0', hasUnread ? 'text-primary-600 dark:text-primary-400 font-medium' : 'text-gray-400 dark:text-gray-500')}>
                          {formatTime(conv.last_message.created_at)}
                        </span>
                      )}
                    </div>
                    <p className={cn('text-xs truncate mt-0.5', hasUnread ? 'text-gray-700 dark:text-gray-200 font-medium' : 'text-gray-500 dark:text-gray-400')}>
                      {getLastMessagePreview(conv) || 'No messages yet'}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
