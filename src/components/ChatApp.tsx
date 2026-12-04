import { useEffect, useState, useCallback, useRef } from 'react'
import { Menu, Moon, Sun, LogOut, MessageSquare } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import type { Theme } from '../context/ThemeContext'
import type { CallMode, ConversationWithDetails, Profile, PublicProfile, Message, MessageReaction, ConversationReadState } from '../types'
import { supabase } from '../lib/supabase'
import ConversationList from './ConversationList'
import ChatWindow from './ChatWindow'
import NewConversationModal from './NewConversationModal'
import ProfileModal from './ProfileModal'
import { useOnlineStatus } from '../hooks/useRealtime'
import { markConversationsDelivered } from '../lib/receipts'
import { useCalls } from '../hooks/useCalls'
import { useChatNavigation } from '../hooks/useChatNavigation'
import CallScreen from './CallScreen'
import IncomingCallModal from './IncomingCallModal'

interface Props {
  theme: Theme
  toggleTheme: () => void
}

export default function ChatApp({ theme, toggleTheme }: Props) {
  const { profile, session, signOut } = useAuth()
  const { isOnline } = useOnlineStatus()
  const [conversations, setConversations] = useState<ConversationWithDetails[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [reactions, setReactions] = useState<MessageReaction[]>([])
  const userId = profile?.id
  const { call, summary, participants, remotePeers, startCall, acceptCall, rejectCall, endCall, flipCamera, toggleScreenShare, dismissSummary } = useCalls(userId)
  const callActive = call !== null && call.state !== 'incoming' && call.state !== 'failed'
  const [showNewConv, setShowNewConv] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const { selectedId, selectChat, goBack, exitHint, leaveCallPrompt, dismissLeaveCall } = useChatNavigation(callActive, showNewConv || showProfile)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [readStates, setReadStates] = useState<Map<string, string>>(new Map())
  const [memberReadStates, setMemberReadStates] = useState<Map<string, string>>(new Map())
  const [memberDeliveredStates, setMemberDeliveredStates] = useState<Map<string, string>>(new Map())
  const profilesCache = useRef<Map<string, Profile>>(new Map())
  const deliveryCatchUpRef = useRef<string | null>(null)

  // Load conversations
  const loadConversations = useCallback(async () => {
    if (!profile) return
    const { data: memberships } = await supabase
      .from('conversation_members')
      .select('conversation_id')
      .eq('user_id', profile.id)

    if (!memberships || memberships.length === 0) {
      setConversations([])
      return
    }

    const convIds = memberships.map(m => m.conversation_id)
    const { data: convs } = await supabase
      .from('conversations')
      .select('*')
      .in('id', convIds)
      .order('created_at', { ascending: false })

    if (!convs) return

    // Load all members for these conversations
    const { data: allMembers } = await supabase
      .from('conversation_members')
      .select('conversation_id, user_id')
      .in('conversation_id', convIds)

    const memberUserIds = allMembers ? [...new Set(allMembers.map(m => m.user_id))] : []
    const { data: profiles } = await supabase
      .from('profiles')
      .select('*')
      .in('id', memberUserIds)

    if (profiles) {
      profiles.forEach(p => profilesCache.current.set(p.id, p as Profile))
    }

    // Load last message for each conversation
    const convsWithDetails: ConversationWithDetails[] = []
    for (const conv of convs) {
      const { data: lastMsg } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conv.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      const convMembers = allMembers
        ?.filter(m => m.conversation_id === conv.id)
        .map(m => profilesCache.current.get(m.user_id))
        .filter((p): p is Profile => p !== undefined) || []

      convsWithDetails.push({
        ...conv,
        members: convMembers,
        last_message: lastMsg as Message | null,
      })
    }

    setConversations(convsWithDetails)

    // Load read state for all conversations
    const { data: readData } = await supabase
      .from('conversation_read_state')
      .select('*')
      .in('conversation_id', convIds)
      .eq('user_id', profile.id)

    const readMap = new Map<string, string>()
    ;(readData as ConversationReadState[] || []).forEach(r => {
      readMap.set(r.conversation_id, r.last_read_at)
    })
    setReadStates(readMap)

    if (deliveryCatchUpRef.current !== profile.id) {
      deliveryCatchUpRef.current = profile.id
      void markConversationsDelivered(convIds, profile.id)
    }
  }, [profile])

  useEffect(() => {
    loadConversations()
  }, [loadConversations])

  // Subscribe to conversation changes
  useEffect(() => {
    if (!profile) return
    const channel = supabase
      .channel('conversations-changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${profile.id}` },
        () => { loadConversations() }
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const message = payload.new as Message
            if (message.sender_id !== profile.id) void markConversationsDelivered([message.conversation_id], profile.id)
          }
          loadConversations()
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [profile, loadConversations])

  // Load messages for selected conversation
  const loadMessages = useCallback(async (convId: string) => {
    setLoadingMessages(true)
    const { data: msgs } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', convId)
      .order('created_at', { ascending: true })

    setMessages(msgs as Message[] || [])

    // Load reactions
    const { data: reacts } = await supabase
      .from('message_reactions')
      .select('*')
      .in('message_id', (msgs || []).map(m => m.id))

    setReactions(reacts as MessageReaction[] || [])
    setLoadingMessages(false)
  }, [])

  // Mark conversation as read when selected
  const markAsRead = useCallback(async (convId: string) => {
    if (!userId) return
    const now = new Date().toISOString()
    setReadStates(prev => { const m = new Map(prev); m.set(convId, now); return m })
    await supabase
      .from('conversation_read_state')
      .upsert({ conversation_id: convId, user_id: userId, last_read_at: now }, { onConflict: 'conversation_id,user_id' })
  }, [userId])

  useEffect(() => {
    if (!selectedId) {
      setMessages([])
      setReactions([])
      setMemberReadStates(new Map())
      setMemberDeliveredStates(new Map())
      return
    }

    loadMessages(selectedId)
    markAsRead(selectedId)

    // Load all members' read states for this conversation (keyed by user_id)
    ;(async () => {
      const { data: allReadStates } = await supabase
        .from('conversation_read_state')
        .select('*')
        .eq('conversation_id', selectedId)
      const memberReadMap = new Map<string, string>()
      const memberDeliveredMap = new Map<string, string>()
      ;(allReadStates as ConversationReadState[] || []).forEach(r => {
        memberReadMap.set(r.user_id, r.last_read_at)
        if (r.last_delivered_at) memberDeliveredMap.set(r.user_id, r.last_delivered_at)
      })
      setMemberReadStates(memberReadMap)
      setMemberDeliveredStates(memberDeliveredMap)
    })()

  }, [selectedId, loadMessages, markAsRead])

  useEffect(() => {
    if (!selectedId) return

    const channel = supabase
      .channel(`messages-${selectedId}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${selectedId}` },
        (payload) => {
          const message = payload.new as Message
          setMessages(prev => prev.some(item => item.id === message.id) ? prev : [...prev, message])
        }
      )
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${selectedId}` },
        (payload) => {
          setMessages(prev => prev.map(m => m.id === payload.new.id ? payload.new as Message : m))
        }
      )
      .on('postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${selectedId}` },
        (payload) => {
          setMessages(prev => prev.filter(m => m.id !== payload.old.id))
        }
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'message_reactions' },
        async (payload) => {
          if (payload.eventType === 'INSERT') {
            const reaction = payload.new as MessageReaction
            setReactions(prev => prev.some(item => item.id === reaction.id) ? prev : [...prev, reaction])
          } else if (payload.eventType === 'DELETE') {
            setReactions(prev => prev.filter(r => r.id !== payload.old.id))
          }
        }
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'conversation_read_state' },
        (payload) => {
          const rs = payload.new as ConversationReadState
          if (rs.conversation_id !== selectedId) return
          setMemberReadStates(prev => { const m = new Map(prev); m.set(rs.user_id, rs.last_read_at); return m })
          if (rs.last_delivered_at) {
            const delivered = rs.last_delivered_at
            setMemberDeliveredStates(prev => { const m = new Map(prev); m.set(rs.user_id, delivered); return m })
          }
          if (rs.user_id === profile?.id) {
            setReadStates(prev => { const m = new Map(prev); m.set(rs.conversation_id, rs.last_read_at); return m })
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [selectedId, userId])

  const selectedConv = conversations.find(c => c.id === selectedId) || null
  const members = selectedConv?.members ?? []

  const handleStartCall = useCallback((mode: CallMode) => {
    if (!selectedId) return
    const peer = selectedConv?.type === 'group' ? null : members.find(m => m.id !== userId) ?? null
    if (selectedConv?.type !== 'group' && !peer) return
    const label = selectedConv?.title || peer?.display_name || 'Unknown'
    void startCall(selectedId, peer, mode, label)
  }, [selectedConv, members, selectedId, userId, startCall])

  const [sendMessageError, setSendMessageError] = useState<string | null>(null)
  const handleSendMessage = useCallback(async (content: string, type?: 'text' | 'image' | 'file', fileUrl?: string, fileName?: string, replyTo?: string | null) => {
    if (!selectedId || !userId) return
    setSendMessageError(null)
    const payload = {
      conversation_id: selectedId,
      sender_id: userId,
      content: type === 'text' || !type ? content : null,
      type: type || 'text',
      file_url: fileUrl || null,
      file_name: fileName || null,
      reply_to: replyTo || null,
    }
    const tempId = `temp-${crypto.randomUUID()}`
    setMessages(prev => [...prev, { ...payload, id: tempId, edited_at: null, deleted_at: null, created_at: new Date().toISOString() }])

    const { data: message, error } = await supabase.from('messages').insert(payload).select().single()
    if (error || !message) {
      console.error('Error sending message:', error)
      setMessages(prev => prev.filter(item => item.id !== tempId))
      setSendMessageError('Could not send your message. Please try again.')
      return
    }
    setMessages(prev => {
      const withoutTemp = prev.filter(item => item.id !== tempId)
      return withoutTemp.some(item => item.id === message.id) ? withoutTemp : [...withoutTemp, message as Message]
    })
    markAsRead(selectedId)
  }, [selectedId, userId, markAsRead])

  const handleEditMessage = useCallback(async (msgId: string, newContent: string) => {
    const editedAt = new Date().toISOString()
    const { error } = await supabase
      .from('messages')
      .update({ content: newContent, edited_at: editedAt })
      .eq('id', msgId)
    if (error) {
      console.error('Error editing message:', error)
      return
    }
    setMessages(prev => prev.map(message => message.id === msgId ? { ...message, content: newContent, edited_at: editedAt } : message))
  }, [])

  const handleDeleteMessage = useCallback(async (msgId: string) => {
    const deletedAt = new Date().toISOString()
    const { error } = await supabase
      .from('messages')
      .update({ content: null, deleted_at: deletedAt, file_url: null })
      .eq('id', msgId)
    if (error) {
      console.error('Error deleting message:', error)
      return
    }
    setMessages(prev => prev.map(message => message.id === msgId ? { ...message, content: null, deleted_at: deletedAt, file_url: null } : message))
  }, [])

  const handleToggleReaction = useCallback(async (msgId: string, emoji: string) => {
    if (!profile) return
    const { data: existing } = await supabase
      .from('message_reactions')
      .select('id')
      .eq('message_id', msgId)
      .eq('user_id', profile.id)
      .eq('emoji', emoji)
      .maybeSingle()

    if (existing) {
      const { error } = await supabase.from('message_reactions').delete().eq('id', existing.id)
      if (!error) setReactions(prev => prev.filter(reaction => reaction.id !== existing.id))
    } else {
      const { data: reaction, error } = await supabase.from('message_reactions').insert({
        message_id: msgId,
        user_id: profile.id,
        emoji,
      }).select().single()
      if (!error && reaction) {
        setReactions(prev => prev.some(item => item.id === reaction.id) ? prev : [...prev, reaction as MessageReaction])
      }
    }
  }, [profile])

  const handleNewConversation = useCallback(async (selectedProfiles: PublicProfile[], title?: string) => {
    const currentUserId = session?.user.id
    if (!profile || !currentUserId || selectedProfiles.length === 0) return
    setCreateError(null)

    const isGroup = selectedProfiles.length > 1

    // For direct chats, check if a conversation already exists between these two users
    if (!isGroup) {
      const otherUser = selectedProfiles[0]
      const { data: myMemberships } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', currentUserId)

      if (myMemberships && myMemberships.length > 0) {
        const myConvIds = myMemberships.map(m => m.conversation_id)
        const { data: theirMemberships } = await supabase
          .from('conversation_members')
          .select('conversation_id')
          .eq('user_id', otherUser.id)
          .in('conversation_id', myConvIds)

        if (theirMemberships && theirMemberships.length > 0) {
          // Find the direct (non-group) conversation
          const sharedConvIds = theirMemberships.map(m => m.conversation_id)
          const { data: existingConv } = await supabase
            .from('conversations')
            .select('*')
            .in('id', sharedConvIds)
            .eq('type', 'direct')
            .maybeSingle()

          if (existingConv) {
            setShowNewConv(false)
            selectChat(existingConv.id)
            await loadConversations()
            return
          }
        }
      }
    }

    const { data: conv, error } = await supabase.from('conversations').insert({
      title: isGroup ? (title || selectedProfiles.map(p => p.display_name).join(', ')) : null,
      type: isGroup ? 'group' : 'direct',
      created_by: currentUserId,
    }).select('id').single()

    if (error || !conv) {
      console.error('Error creating conversation:', error)
      setCreateError('Could not create the conversation. Please try again.')
      return
    }

    // Add current user and selected users as members
    const memberInserts = [
      { conversation_id: conv.id, user_id: currentUserId },
      ...selectedProfiles.map(p => ({ conversation_id: conv.id, user_id: p.id })),
    ]
    const { error: memberError } = await supabase.from('conversation_members').insert(memberInserts)

    if (memberError) {
      console.error('Error adding members:', memberError)
      setCreateError('Could not add the selected user to this conversation. Please try again.')
      return
    }

    setShowNewConv(false)
    selectChat(conv.id)
    await loadConversations()
  }, [profile, session?.user.id, loadConversations, selectChat])

  return (
    <div className="app-height flex bg-gray-50 dark:bg-gray-950 overflow-hidden">
      {/* Sidebar */}
      <div className={`${
        selectedId ? 'hidden lg:flex' : 'flex'
      } w-full lg:w-96 shrink-0 flex-col border-r border-gray-200 dark:border-gray-800 glass`}>
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-4 border-b border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-primary-500 flex items-center justify-center">
                <MessageSquare className="w-5 h-5 text-white" />
              </div>
              <h1 className="text-lg font-bold text-gray-900 dark:text-white font-display">Pulse</h1>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={toggleTheme}
                className="p-2 rounded-lg text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={() => setShowProfile(true)}
                className="p-2 rounded-lg text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Profile"
              >
                <span className="block w-4 h-4 rounded-full border-2 border-current" />
              </button>
              <button
                onClick={signOut}
                className="p-2 rounded-lg text-gray-500 hover:text-error-600 dark:text-gray-400 dark:hover:text-error-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ConversationList
            conversations={conversations}
            selectedId={selectedId}
            onSelect={(id) => {
              selectChat(id)
              markAsRead(id)
            }}
            onNewConversation={() => setShowNewConv(true)}
            currentUserId={profile?.id || ''}
            isOnline={isOnline}
            readStates={readStates}
          />
        </div>
      </div>

      {/* Chat area */}
      {selectedConv ? (
        <div key={selectedConv.id} className="flex-1 flex flex-col min-w-0 animate-slide-in-right">
          <ChatWindow
            conversation={selectedConv}
            messages={messages}
            reactions={reactions}
            members={members}
            currentUserId={profile?.id || ''}
            onSendMessage={handleSendMessage}
            onEditMessage={handleEditMessage}
            onDeleteMessage={handleDeleteMessage}
            onToggleReaction={handleToggleReaction}
            onBack={goBack}
            loading={loadingMessages}
            isOnline={isOnline}
            sendMessageError={sendMessageError}
            onDismissSendError={() => setSendMessageError(null)}
            readStates={readStates}
            memberReadStates={memberReadStates}
            memberDeliveredStates={memberDeliveredStates}
            onStartCall={handleStartCall}
          />
        </div>
      ) : (
        <div className="hidden lg:flex flex-1 items-center justify-center bg-gray-50 dark:bg-gray-950">
          <div className="text-center max-w-sm px-6">
            <div className="w-20 h-20 rounded-3xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto mb-4">
              <MessageSquare className="w-10 h-10 text-gray-400 dark:text-gray-600" />
            </div>
            <h2 className="text-xl font-semibold text-gray-700 dark:text-gray-300 mb-2">No conversation selected</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
              Choose a conversation from the sidebar, or start a new one to begin chatting.
            </p>
            <button
              onClick={() => setShowNewConv(true)}
              className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white font-medium rounded-xl px-5 py-2.5 transition-colors"
            >
              <Menu className="w-4 h-4" />
              Start a conversation
            </button>
          </div>
        </div>
      )}

      {exitHint && (
        <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[80] rounded-xl bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-sm font-medium px-4 py-2.5 shadow-lg animate-slide-up">
          Press back again to exit
        </div>
      )}

      {leaveCallPrompt && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
          <div role="alertdialog" aria-labelledby="leave-call-title" className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl max-w-sm w-full p-6 animate-scale-in">
            <h3 id="leave-call-title" className="text-base font-semibold text-gray-900 dark:text-white mb-1">End call?</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">Going back will end your call with {call?.peer?.display_name || 'this person'}.</p>
            <div className="flex gap-2">
              <button
                onClick={dismissLeaveCall}
                className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-medium rounded-xl px-4 py-2.5 transition-colors"
              >
                Stay
              </button>
              <button
                onClick={() => { dismissLeaveCall(); endCall() }}
                className="flex-1 bg-error-500 hover:bg-error-600 text-white font-medium rounded-xl px-4 py-2.5 transition-colors"
              >
                End call
              </button>
            </div>
          </div>
        </div>
      )}

      {showNewConv && (
        <NewConversationModal
          onClose={() => { setShowNewConv(false); setCreateError(null) }}
          onCreate={handleNewConversation}
          currentUserId={profile?.id || ''}
          error={createError}
        />
      )}

      {showProfile && profile && (
        <ProfileModal onClose={() => setShowProfile(false)} />
      )}

      {call?.state === 'incoming' && (
        <IncomingCallModal mode={call.mode} caller={call.peer} onAccept={acceptCall} onReject={rejectCall} />
      )}

      {call && call.state !== 'incoming' && (
        <CallScreen
          mode={call.mode}
          state={call.state}
          reconnecting={call.reconnecting}
          screenSharing={call.screenSharing}
          displayName={call.label || call.peer?.display_name || 'Unknown'}
          avatarProfile={call.peer}
          localStream={call.localStream}
          remoteStream={call.remoteStream}
          remotePeers={remotePeers}
          error={call.error}
          summary={summary}
          participants={participants}
          isGroup={selectedConv?.type === 'group'}
          onEnd={endCall}
          onFlipCamera={flipCamera}
          onToggleScreenShare={toggleScreenShare}
          onDismissSummary={dismissSummary}
        />
      )}
    </div>
  )
}
