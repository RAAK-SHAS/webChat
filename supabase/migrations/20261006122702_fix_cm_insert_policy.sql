/*
# Fix conversation_members INSERT policy

1. Problem
   The original `cm_insert_own` policy only allowed inserting rows where `user_id = auth.uid()`.
   When creating a new conversation, the app batch-inserts membership rows for BOTH the current
   user and the selected other user(s). PostgreSQL evaluates RLS WITH CHECK per-row and aborts
   the entire INSERT if ANY row fails, so no members were added at all. This caused:
   - Conversation created but invisible (SELECT policy requires membership)
   - Messages could not be sent (INSERT policy requires membership)
   - Conversation disappeared after refresh

2. Fix
   Update the INSERT policy to also allow inserting members into conversations that the
   current user created. This lets the conversation creator invite other users.

3. Security
   - Users can still only insert their OWN membership row (auth.uid() = user_id)
   - OR insert any user's membership row into a conversation they created (created_by = auth.uid())
   - This is appropriate for a chat app where the creator needs to add participants
*/

DROP POLICY IF EXISTS "cm_insert_own" ON conversation_members;
CREATE POLICY "cm_insert_own" ON conversation_members
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = conversation_members.conversation_id
      AND c.created_by = auth.uid()
    )
  );
