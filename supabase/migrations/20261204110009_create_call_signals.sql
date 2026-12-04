/*
# Create call signals table for group mesh calls

1. Purpose
   In a group call every participant must connect directly to every other
   participant. Devices exchange connection details ("I can offer this", "here
   is my answer") pairwise. This table stores those one-to-one messages, each
   addressed to a specific device, delivered in real time.

2. New tables
   - `call_signals`: one row per connection message.
     - `call_id`: the call the message belongs to (deleted with its call).
     - `sender_id`: the device that created the message (always the current user).
     - `recipient_id`: the only user allowed to read this message.
     - `kind`: 'offer' or 'answer'.
     - `payload`: the connection description itself.
     - `created_at`: timestamp.

3. Security
   - RLS enabled.
   - SELECT: only the intended recipient can read a signal.
   - INSERT: a signed-in user can only send signals as themselves, and only
     for calls in conversations they belong to.
   - No UPDATE or DELETE access.

4. Realtime
   - Added to the realtime publication so signals arrive instantly.
*/

CREATE TABLE IF NOT EXISTS call_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('offer', 'answer')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE call_signals ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON call_signals TO authenticated;

DROP POLICY IF EXISTS "call_signals_select_recipient" ON call_signals;
CREATE POLICY "call_signals_select_recipient" ON call_signals
  FOR SELECT TO authenticated
  USING (auth.uid() = recipient_id);

DROP POLICY IF EXISTS "call_signals_insert_sender" ON call_signals;
CREATE POLICY "call_signals_insert_sender" ON call_signals
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1 FROM calls c
      WHERE c.id = call_id
        AND is_conversation_member(c.conversation_id, auth.uid())
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables pt
    WHERE pt.pubname = 'supabase_realtime'
      AND pt.schemaname = 'public'
      AND pt.tablename = 'call_signals'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.call_signals';
  END IF;
END $$;
