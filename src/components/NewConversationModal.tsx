import { useState, useEffect, useMemo } from 'react'
import { X, Search, UserPlus, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Profile } from '../types'
import Avatar from './Avatar'
import { cn } from '../lib/utils'

interface Props {
  onClose: () => void
  onCreate: (selected: Profile[], title?: string) => void
  currentUserId: string
  error?: string | null
}

export default function NewConversationModal({ onClose, onCreate, currentUserId, error }: Props) {
  const { profile } = useAuth()
  const [search, setSearch] = useState('')
  const [allUsers, setAllUsers] = useState<Profile[]>([])
  const [selected, setSelected] = useState<Profile[]>([])
  const [groupTitle, setGroupTitle] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function loadUsers() {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .neq('id', currentUserId)
        .order('display_name')

      if (error) {
        console.error('Error loading users:', error)
      }
      setAllUsers((data as Profile[]) || [])
      setLoading(false)
    }
    loadUsers()
  }, [currentUserId])

  const filtered = useMemo(() => {
    if (!search.trim()) return allUsers
    const q = search.toLowerCase()
    return allUsers.filter(u =>
      u.display_name.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    )
  }, [allUsers, search])

  function toggleSelect(user: Profile) {
    setSelected(prev =>
      prev.find(u => u.id === user.id)
        ? prev.filter(u => u.id !== user.id)
        : [...prev, user]
    )
  }

  const isGroup = selected.length > 1

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <h2 className="font-semibold text-gray-900 dark:text-white">New Conversation</h2>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Selected users */}
        {selected.length > 0 && (
          <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-800">
            {isGroup && (
              <input
                type="text"
                value={groupTitle}
                onChange={e => setGroupTitle(e.target.value)}
                placeholder="Group name (optional)"
                className="w-full bg-gray-100 dark:bg-gray-800 rounded-xl px-3 py-2 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 mb-2"
              />
            )}
            <div className="flex flex-wrap gap-2">
              {selected.map(user => (
                <div key={user.id} className="flex items-center gap-1.5 bg-primary-50 dark:bg-primary-500/10 rounded-full pl-1 pr-2 py-1">
                  <Avatar profile={user} size="sm" className="!w-6 !h-6" />
                  <span className="text-xs font-medium text-primary-700 dark:text-primary-300">{user.display_name}</span>
                  <button
                    onClick={() => toggleSelect(user)}
                    className="text-primary-400 hover:text-primary-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Search */}
        <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-800">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search users..."
              className="w-full bg-gray-100 dark:bg-gray-800 rounded-xl pl-9 pr-4 py-2.5 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all"
            />
          </div>
        </div>

        {/* User list */}
        <div className="flex-1 overflow-y-auto scrollbar-thin p-2">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <UserPlus className="w-10 h-10 text-gray-300 dark:text-gray-600 mb-2" />
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {search ? 'No users found' : 'No other users yet'}
              </p>
            </div>
          ) : (
            filtered.map(user => {
              const isSelected = selected.find(u => u.id === user.id)
              return (
                <button
                  key={user.id}
                  onClick={() => toggleSelect(user)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-left',
                    isSelected ? 'bg-primary-50 dark:bg-primary-500/10' : 'hover:bg-gray-100 dark:hover:bg-gray-800'
                  )}
                >
                  <Avatar profile={user} size="md" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm text-gray-900 dark:text-white truncate">{user.display_name}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate">@{user.username}</p>
                  </div>
                  <div className={cn(
                    'w-5 h-5 rounded-full border-2 transition-colors shrink-0',
                    isSelected ? 'bg-primary-500 border-primary-500' : 'border-gray-300 dark:border-gray-600'
                  )}>
                    {isSelected && (
                      <svg viewBox="0 0 20 20" fill="white" className="w-full h-full">
                        <path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-8 8a1 1 0 01-1.4 0l-4-4a1 1 0 011.4-1.4L8 12.6l7.3-7.3a1 1 0 011.4 0z" clipRule="evenodd" />
                      </svg>
                    )}
                  </div>
                </button>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-gray-200 dark:border-gray-800">
          {error && (
            <div className="text-sm text-error-600 dark:text-error-400 bg-error-50 dark:bg-error-500/10 rounded-lg px-3 py-2 mb-3 animate-fade-in">
              {error}
            </div>
          )}
          <button
            onClick={() => onCreate(selected, groupTitle || undefined)}
            disabled={selected.length === 0}
            className="w-full bg-primary-500 hover:bg-primary-600 text-white font-medium rounded-xl py-2.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isGroup ? `Create Group (${selected.length})` : selected.length === 1 ? 'Start Chat' : 'Select users'}
          </button>
        </div>
      </div>
    </div>
  )
}
