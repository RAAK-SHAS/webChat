/*
# Support group call ringing

1. Purpose
   Today a call row names exactly one callee, so in a group conversation only
   that one person's device ever rings. This migration lets a call target the
   whole conversation: the caller creates one row with no specific callee, every
   conversation member's device receives it and rings, and the first member to
   answer connects with the caller.

2. Modified tables
   - `calls`: `callee_id` is now nullable. A null `callee_id` means "ring every
     member of the conversation" (group call). One-to-one calls keep setting
     `callee_id` to the person being called, so nothing changes for them.
   - New index on `conversation_id` for member-scoped lookups.

3. Security
   - RLS stays enabled; no new grants. Policies are widened within the same
     trust boundary (conversation members):
     - SELECT: the caller, the callee, or any member of the call's conversation
       can see the call. This is what makes every member's device receive the
       ring and later status changes (answered / ended) in real time.
     - INSERT: still only the caller creates a call, and only between members
       of the same conversation. For group calls (callee_id null) only the
       caller's own membership is checked.
     - UPDATE: still restricted to the status / answer / timestamp columns by
       the existing column grant; now any conversation member may write them,
       because the first answering member must record their answer.
*/

ALTER TABLE calls ALTER COLUMN callee_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_calls_conversation ON calls(conversation_id);

DROP POLICY IF EXISTS "calls_select_participant" ON calls;
CREATE POLICY "calls_select_participant" ON calls
  FOR SELECT TO authenticated
  USING (
    auth.uid() = caller_id
    OR auth.uid() = callee_id
    OR is_conversation_member(conversation_id, auth.uid())
  );

DROP POLICY IF EXISTS "calls_insert_caller" ON calls;
CREATE POLICY "calls_insert_caller" ON calls
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = caller_id
    AND is_conversation_member(conversation_id, auth.uid())
    AND (callee_id IS NULL OR is_conversation_member(conversation_id, callee_id))
  );

DROP POLICY IF EXISTS "calls_update_participant" ON calls;
CREATE POLICY "calls_update_participant" ON calls
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = caller_id
    OR auth.uid() = callee_id
    OR is_conversation_member(conversation_id, auth.uid())
  )
  WITH CHECK (
    auth.uid() = caller_id
    OR auth.uid() = callee_id
    OR is_conversation_member(conversation_id, auth.uid())
  );
