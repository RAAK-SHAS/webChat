/*
# Create call participants table

1. Purpose
   Lets everyone on a group call see a live list of who is ringing, who has
   answered, and who declined or missed the call. Each person's device writes
   its own row for a call, and all devices on the call receive every change in
   real time.

2. New tables
   - `call_participants`: one row per person per call.
     - `call_id`: the call this status belongs to (deleted with its call).
     - `user_id`: the person whose device wrote this row.
     - `state`: 'ringing', 'answered', 'declined' or 'missed'.
     - `updated_at`: last change time.
     - Unique on (call_id, user_id) so one device cannot create duplicates.

3. Security
   - RLS enabled.
   - SELECT: only members of the call's conversation can read participant rows.
   - INSERT: a signed-in user may only create a row for themselves, and only
     for calls in conversations they belong to.
   - UPDATE: a user may only change their own row (status and timestamp
     columns via the table grant).
   - No DELETE access is granted.

4. Realtime
   - The table is added to the realtime publication so status changes reach
     all call participants instantly.
*/

CREATE TABLE IF NOT EXISTS call_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'ringing' CHECK (state IN ('ringing', 'answered', 'declined', 'missed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (call_id, user_id)
);

ALTER TABLE call_participants ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON call_participants TO authenticated;

DROP POLICY IF EXISTS "call_participants_select_member" ON call_participants;
CREATE POLICY "call_participants_select_member" ON call_participants
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM calls c
      WHERE c.id = call_id
        AND (auth.uid() = c.caller_id
          OR auth.uid() = c.callee_id
          OR is_conversation_member(c.conversation_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS "call_participants_insert_self" ON call_participants;
CREATE POLICY "call_participants_insert_self" ON call_participants
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM calls c
      WHERE c.id = call_id
        AND is_conversation_member(c.conversation_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "call_participants_update_self" ON call_participants;
CREATE POLICY "call_participants_update_self" ON call_participants
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables pt
    WHERE pt.pubname = 'supabase_realtime'
      AND pt.schemaname = 'public'
      AND pt.tablename = 'call_participants'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.call_participants';
  END IF;
END $$;
