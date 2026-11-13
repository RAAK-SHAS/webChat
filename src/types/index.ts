export interface Profile {
  id: string
  email: string
  username: string
  display_name: string
  avatar_url: string | null
  last_seen: string
  created_at: string
}

export type PublicProfile = Omit<Profile, 'email'>

export interface Conversation {
  id: string
  title: string | null
  type: 'direct' | 'group'
  created_by: string
  created_at: string
}

export interface ConversationMember {
  id: string
  conversation_id: string
  user_id: string
  joined_at: string
}

export interface ConversationReadState {
  id: string
  conversation_id: string
  user_id: string
  last_read_at: string
  last_delivered_at: string | null
}

export interface Message {
  id: string
  conversation_id: string
  sender_id: string
  content: string | null
  type: 'text' | 'image' | 'file' | 'call'
  file_url: string | null
  file_name: string | null
  reply_to: string | null
  edited_at: string | null
  deleted_at: string | null
  created_at: string
}

export interface MessageReaction {
  id: string
  message_id: string
  user_id: string
  emoji: string
  created_at: string
}

export type CallMode = 'voice' | 'video'

export type DeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read'

export type CallStatus = 'ringing' | 'accepted' | 'rejected' | 'ended' | 'missed'

export interface CallRecord {
  id: string
  conversation_id: string
  caller_id: string
  callee_id: string
  mode: CallMode
  status: CallStatus
  offer: RTCSessionDescriptionInit
  answer: RTCSessionDescriptionInit | null
  created_at: string
  answered_at: string | null
  ended_at: string | null
}

export interface ConversationWithDetails extends Conversation {
  members?: Profile[]
  last_message?: Message | null
  unread_count?: number
}
