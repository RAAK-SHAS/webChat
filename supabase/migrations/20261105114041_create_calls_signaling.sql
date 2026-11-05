/*
# Create calls table for one-to-one voice and video call signaling

1. Purpose
   Stores each call attempt so the two people on a call can find each other,
   exchange connection details, and keep the call status in sync in real time.

2. New Tables
   - `calls`: one row per call attempt.
     - `conversation_id`: the conversation the call belongs to.
     - `caller_id` / `callee_id`: who started the call and who is being called.
     - `mode`: 'voice' or 'video'.
     - `status`: 'ringing', 'accepted', 'rejected', 'ended' or 'missed'.
     - `offer` / `answer`: connection descriptions exchanged between the two devices.
     - `created_at`, `answered_at`, `ended_at`: timestamps for the call lifecycle.

3. Security
   - RLS enabled.
   - Only the caller and the callee can read a call row.
   - Only the caller can create a call, and only between members of the same conversation.
   - Participants can update only the status and answer columns, so the offer and
     participants cannot be changed after a call is created.
   - No DELETE access is granted.

4. Realtime
   - The table is added to the realtime publication so both users receive
     incoming-call and status-change events instantly.

5. Notes
   - Indexes on caller_id and callee_id support looking up a user's calls.
*/

CREATE TABLE IF NOT EXISTS calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  caller_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  callee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('voice', 'video')),
  status text NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing', 'accepted', 'rejected', 'ended', 'missed')),
  offer jsonb NOT NULL,
  answer jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  ended_at timestamptz,
  CHECK (caller_id <> callee_id)
);

CREATE INDEX IF NOT EXISTS idx_calls_caller ON calls(caller_id);
CREATE INDEX IF NOT EXISTS idx_calls_callee ON calls(callee_id);

ALTER TABLE calls ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON calls TO authenticated;
GRANT UPDATE (status, answer, answered_at, ended_at) ON calls TO authenticated;

DROP POLICY IF EXISTS "calls_select_participant" ON calls;
CREATE POLICY "calls_select_participant" ON calls
  FOR SELECT TO authenticated
  USING (auth.uid() = caller_id OR auth.uid() = callee_id);

DROP POLICY IF EXISTS "calls_insert_caller" ON calls;
CREATE POLICY "calls_insert_caller" ON calls
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = caller_id
    AND is_conversation_member(conversation_id, auth.uid())
    AND is_conversation_member(conversation_id, callee_id)
  );

DROP POLICY IF EXISTS "calls_update_participant" ON calls;
CREATE POLICY "calls_update_participant" ON calls
  FOR UPDATE TO authenticated
  USING (auth.uid() = caller_id OR auth.uid() = callee_id)
  WITH CHECK (auth.uid() = caller_id OR auth.uid() = callee_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables pt
    WHERE pt.pubname = 'supabase_realtime'
      AND pt.schemaname = 'public'
      AND pt.tablename = 'calls'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.calls';
  END IF;
END $$;
