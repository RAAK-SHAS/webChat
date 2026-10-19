/*
# Enable realtime on chat tables

1. Purpose
   Postgres Changes (cdc) were not being delivered to other clients because
   the `supabase_realtime` publication had no application tables added to it.
   Only the internal realtime.messages_* partitioned table was published.

2. Changes
   - Add `messages`, `message_reactions`, `conversations`, `conversation_members`,
     and `profiles` to the `supabase_realtime` publication so inserts/updates/deletes
     broadcast to subscribed clients.

3. Security
   - RLS is already enabled on every table. Realtime respects RLS: a client only
     receives row events it is authorized to read, so adding a table to the
     publication does not expose rows that RLS already restricts.

4. Idempotency
   - Re-running `ALTER PUBLICATION ... ADD TABLE` for already-present tables is a
     no-op in newer Postgres; to be safe we wrap in a DO block that checks
     membership before adding.
*/

DO $$
DECLARE
  t text;
  pub text := 'supabase_realtime';
BEGIN
  FOREACH t IN ARRAY ARRAY['messages','message_reactions','conversations','conversation_members','profiles'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables pt
      WHERE pt.pubname = pub
        AND pt.schemaname = 'public'
        AND pt.tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION %I ADD TABLE public.%I', pub, t);
    END IF;
  END LOOP;
END $$;
