/*
# Add read receipts support

1. Purpose
   Track when each user last read each conversation so we can:
   - Show unread message counts on the conversation list
   - Show read receipts (single/double check) on sent messages

2. New Tables
   - `conversation_read_state`: one row per (user, conversation) with last_read_at timestamp.

3. Security
   - RLS enabled.
   - A user can SELECT/INSERT/UPDATE/DELETE only their own read state rows.
   - Owner column `user_id` defaults to auth.uid() so inserts without user_id still work.

4. Notes
   - Unique constraint on (conversation_id, user_id) so each user has one state row per conversation.
   - Index on user_id for fast "my unread conversations" queries.
*/

CREATE TABLE IF NOT EXISTS conversation_read_state (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, user_id)
);

ALTER TABLE conversation_read_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "crs_select_own" ON conversation_read_state;
CREATE POLICY "crs_select_own" ON conversation_read_state
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "crs_insert_own" ON conversation_read_state;
CREATE POLICY "crs_insert_own" ON conversation_read_state
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "crs_update_own" ON conversation_read_state;
CREATE POLICY "crs_update_own" ON conversation_read_state
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "crs_delete_own" ON conversation_read_state;
CREATE POLICY "crs_delete_own" ON conversation_read_state
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_crs_user ON conversation_read_state(user_id);
CREATE INDEX IF NOT EXISTS idx_crs_conversation ON conversation_read_state(conversation_id);

-- Add read state to realtime publication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables pt
    WHERE pt.pubname = 'supabase_realtime'
      AND pt.schemaname = 'public'
      AND pt.tablename = 'conversation_read_state'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_read_state';
  END IF;
END $$;
