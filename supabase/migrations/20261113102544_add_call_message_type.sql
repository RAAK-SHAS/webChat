/*
# Add 'call' message type

1. Purpose
   Allow call log entries to appear in the chat history after a voice or video
   call ends, is declined, or is missed. These render as centered system
   messages (e.g. "Video call · 5:32", "Missed voice call") rather than chat
   bubbles.

2. Changes
   - Modified `messages` table: the type CHECK constraint now accepts 'call' in
     addition to 'text', 'image', and 'file'. Call messages store a JSON string
     in the content column describing the call mode, duration (seconds), and
     outcome (ended | rejected | missed).

3. Security
   - No policy changes. The existing message policies already allow any
     conversation member to insert and read messages, which covers call entries.
*/

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'messages'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%text%image%file%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE messages DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE messages ADD CONSTRAINT messages_type_check
  CHECK (type IN ('text', 'image', 'file', 'call'));