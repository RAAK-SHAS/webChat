import { useState, useEffect } from 'react'
import { X, Search, UserPlus, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { PublicProfile } from '../types'
import { normalizeUsername, validateUsername } from '../lib/username'
import Avatar from './Avatar'
import { cn } from '../lib/utils'

const PUBLIC_PROFILE_COLUMNS = 'id, username, display_name, avatar_url, last_seen, created_at'

interface Props {
  onClose: () => void
  onCreate: (selected: PublicProfile[], title?: string) => void
  currentUserId: string
  error?: string | null
}

type LookupState =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'found'; user: PublicProfile }
  | { status: 'not_found' }
  | { status: 'error' }

export default function NewConversationModal({ onClose, onCreate, currentUserId, error }: Props) {
  const [query, setQuery] = useState('')
  const [lookup, setLookup] = useState<LookupState>({ status: 'idle' })
  const [selected, setSelected] = useState<PublicProfile[]>([])
  const [groupTitle, setGroupTitle] = useState('')

  const candidate = normalizeUsername(query.replace(/^@/, ''))
  const validationError = candidate ? validateUsername(candidate) : null

  useEffect(() => {
    if (!candidate || validateUsername(candidate)) {
      setLookup({ status: 'idle' })
      return
    }
    setLookup({ status: 'searching' })
    let cancelled = false
    const timer = setTimeout(() => {
      supabase
        .from('profiles')
        .select(PUBLIC_PROFILE_COLUMNS)
        .eq('username', candidate)
        .maybeSingle()
        .then(({ data, error: lookupError }) => {
          if (cancelled) return
          if (lookupError) {
            console.error('Error searching users:', lookupError)
            setLookup({ status: 'error' })
            return
          }
          if (!data || data.id === currentUserId) {
            setLookup({ status: 'not_found' })
            return
          }
          setLookup({ status: 'found', user: data as PublicProfile })
        })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [candidate, currentUserId])

  function addUser(user: PublicProfile) {
    setSelected(prev => prev.some(u => u.id === user.id) ? prev : [...prev, user])
    setQuery('')
  }

  function removeUser(id: string) {
    setSelected(prev => prev.filter(u => u.id !== id))
  }

  const isGroup = selected.length > 1

  function renderResult() {
    if (validationError) return <p className="text-sm text-error-600 dark:text-error-400 px-1">{validationError}</p>
    switch (lookup.status) {
      case 'idle':
        return <p className="text-sm text-gray-500 dark:text-gray-400 px-1">Enter the exact username of the person you want to chat with.</p>
      case 'searching':
        return (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
          </div>
        )
      case 'not_found':
        return (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <UserPlus className="w-10 h-10 text-gray-300 dark:text-gray-600 mb-2" />
            <p className="text-sm text-gray-500 dark:text-gray-400">No user with that exact username</p>
          </div>
        )
      case 'error':
        return <p className="text-sm text-error-600 dark:text-error-400 px-1">Could not search right now. Please try again.</p>
      case 'found': {
        const user = lookup.user
        const isSelected = selected.some(u => u.id === user.id)
        return (
          <button
            onClick={() => (isSelected ? removeUser(user.id) : addUser(user))}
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
      }
    }
  }

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div className="modal rounded-3xl w-full max-w-md max-h-[80vh] flex flex-col animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <h2 className="font-semibold text-gray-900 dark:text-white">New Conversation</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-11 w-11 place-items-center rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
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
                aria-label="Group name"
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
                    onClick={() => removeUser(user.id)}
                    className="text-primary-400 hover:text-primary-600"
                    aria-label={`Remove ${user.display_name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Exact username search */}
        <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-800">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              aria-label="Find people by exact username"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Exact username, e.g. @alex_42"
              autoCapitalize="none"
              autoComplete="off"
              maxLength={21}
              className="w-full bg-gray-100 dark:bg-gray-800 rounded-xl pl-9 pr-4 py-2.5 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all"
            />
          </div>
        </div>

        {/* Result */}
        <div className="flex-1 overflow-y-auto scrollbar-thin p-2">
          {renderResult()}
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
            className="w-full btn-primary font-medium rounded-xl py-2.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isGroup ? `Create Group (${selected.length})` : selected.length === 1 ? 'Start Chat' : 'Select a user'}
          </button>
        </div>
      </div>
    </div>
  )
}
