import { supabase } from './supabase'

const NEVER_READ = '1970-01-01T00:00:00.000Z'

export async function markConversationsDelivered(convIds: string[], userId: string): Promise<void> {
  if (convIds.length === 0) return
  const now = new Date().toISOString()

  const { error: updateError } = await supabase
    .from('conversation_read_state')
    .update({ last_delivered_at: now })
    .eq('user_id', userId)
    .in('conversation_id', convIds)
  if (updateError) {
    console.error('Error recording delivery:', updateError)
    return
  }

  const { error: insertError } = await supabase
    .from('conversation_read_state')
    .upsert(
      convIds.map(conversation_id => ({
        conversation_id,
        user_id: userId,
        last_read_at: NEVER_READ,
        last_delivered_at: now,
      })),
      { onConflict: 'conversation_id,user_id', ignoreDuplicates: true }
    )
  if (insertError) console.error('Error creating delivery state:', insertError)
}
