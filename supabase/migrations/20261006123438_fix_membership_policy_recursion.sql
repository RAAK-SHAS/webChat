/*
# Fix recursive conversation membership policies

1. Problem
   The conversation_members SELECT policy queried conversation_members inside its own policy.
   PostgreSQL re-applied that policy to the nested query and raised:
   `infinite recursion detected in policy for relation conversation_members`.
   Conversation and message queries then failed because their policies depended on membership.

2. Changes
   - Add `is_conversation_member` as a server-side SECURITY DEFINER helper.
   - Replace recursive membership checks in conversation, conversation_members, messages, and reactions policies.
   - Keep the existing creator rule that permits adding invited members.

3. Security
   - The helper uses the authenticated caller's requested user ID only where the calling policy
     already controls the user ID; it runs with a fixed search_path and is not available to anon.
   - All access remains limited to authenticated users who belong to the conversation.
   - No tables, columns, or existing data are removed or changed.
*/

CREATE OR REPLACE FUNCTION public.is_conversation_member(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_members cm
    WHERE cm.conversation_id = p_conversation_id
      AND cm.user_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_conversation_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_conversation_member(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_conversation_member(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "cm_select_member" ON conversation_members;
CREATE POLICY "cm_select_member" ON conversation_members
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_members.conversation_id, auth.uid()));

DROP POLICY IF EXISTS "conversations_select_member" ON conversations;
CREATE POLICY "conversations_select_member" ON conversations
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversations.id, auth.uid()));

DROP POLICY IF EXISTS "conversations_update_member" ON conversations;
CREATE POLICY "conversations_update_member" ON conversations
  FOR UPDATE TO authenticated
  USING (public.is_conversation_member(conversations.id, auth.uid()))
  WITH CHECK (public.is_conversation_member(conversations.id, auth.uid()));

DROP POLICY IF EXISTS "conversations_delete_member" ON conversations;
CREATE POLICY "conversations_delete_member" ON conversations
  FOR DELETE TO authenticated
  USING (public.is_conversation_member(conversations.id, auth.uid()));

DROP POLICY IF EXISTS "messages_select_member" ON messages;
CREATE POLICY "messages_select_member" ON messages
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(messages.conversation_id, auth.uid()));

DROP POLICY IF EXISTS "messages_insert_member" ON messages;
CREATE POLICY "messages_insert_member" ON messages
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND public.is_conversation_member(messages.conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS "reactions_select_member" ON message_reactions;
CREATE POLICY "reactions_select_member" ON message_reactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.messages m
      WHERE m.id = message_reactions.message_id
        AND public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "reactions_insert_own" ON message_reactions;
CREATE POLICY "reactions_insert_own" ON message_reactions
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.messages m
      WHERE m.id = message_reactions.message_id
        AND public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );
