import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Profile } from '../types'

export function useOnlineStatus() {
  const { profile, session } = useAuth()
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set())

  const updatePresence = useCallback(() => {
    if (!session?.user) return undefined
    const channel = supabase.channel('online-users', {
      config: { presence: { key: session.user.id } },
    })

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState()
        const online = new Set<string>()
        Object.keys(state).forEach(key => online.add(key))
        setOnlineUsers(online)
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ user_id: session.user.id })
        }
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [session?.user])

  useEffect(() => {
    const cleanup = updatePresence()
    return cleanup
  }, [updatePresence])

  const isOnline = useCallback((userId: string) => onlineUsers.has(userId), [onlineUsers])

  return { isOnline, onlineUsers }
}

export function useTypingIndicator(conversationId: string | null) {
  const { session } = useAuth()
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!conversationId) return
    const channel = supabase.channel(`typing-${conversationId}`)

    channel
      .on('broadcast', { event: 'typing' }, (payload) => {
        if (payload.payload?.user_id === session?.user?.id) return
        setTypingUsers(prev => {
          const next = new Set(prev)
          if (payload.payload?.isTyping) {
            next.add(payload.payload.user_id)
          } else {
            next.delete(payload.payload.user_id)
          }
          return next
        })
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
      setTypingUsers(new Set())
    }
  }, [conversationId, session?.user?.id])

  const sendTyping = useCallback((isTyping: boolean) => {
    if (!conversationId || !session?.user?.id) return
    const channel = supabase.channel(`typing-${conversationId}`)
    channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { user_id: session.user.id, isTyping },
    })
  }, [conversationId, session?.user?.id])

  return { typingUsers, sendTyping }
}
