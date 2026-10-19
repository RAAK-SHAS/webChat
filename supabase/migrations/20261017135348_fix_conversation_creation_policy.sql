/*
# Fix conversation creation policy

1. Problem
   A new conversation has no membership row at the moment it is inserted.
   The previous SELECT policy only allowed existing members, so the creator could not
   receive the inserted row and conversation creation failed during the initial request.

2. Changes
   - Allow a signed-in creator to select their own newly created conversation.
   - Keep membership-based access for all other conversation reads.

3. Security
   - Only the authenticated creator or an existing conversation member can read a conversation.
   - Insert access still requires `created_by = auth.uid()`.
   - No data is deleted or modified.
*/

DROP POLICY IF EXISTS "conversations_select_member" ON conversations;
CREATE POLICY "conversations_select_member" ON conversations
  FOR SELECT TO authenticated
  USING (
    conversations.created_by = auth.uid()
    OR public.is_conversation_member(conversations.id, auth.uid())
  );
