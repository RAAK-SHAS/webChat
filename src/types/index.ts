export interface Profile {
  id: string
  email: string
  username: string
  display_name: string
  avatar_url: string | null
  last_seen: string
  created_at: string
}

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
}

export interface Message {
  id: string
  conversation_id: string
  sender_id: string
  content: string | null
  type: 'text' | 'image' | 'file'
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

export interface ConversationWithDetails extends Conversation {
  members?: Profile[]
  last_message?: Message | null
  unread_count?: number
}
