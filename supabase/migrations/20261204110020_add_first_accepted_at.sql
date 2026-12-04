/*
# Track who accepted a call and update call message outcome

1. Purpose
   Two changes for group calls:
   a) The calls table previously recorded one answer only. In a group, several
      people answer, so each participant now records their own acceptance.
      "Who answered" is already visible in call_participants (state 'answered');
      this migration only stops the old single-answer column from being the
      source of truth.
   b) Call log entries in the chat showed only a duration. Missed and declined
      calls need to name the caller, and group calls should say how many people
      answered, so the stored outcome now includes participant counts.

2. Modified tables
   - `calls`: adds `first_accepted_at` (timestamp, nullable) recording when the
     first participant accepted. Kept in sync alongside `call_participants`.

3. Security
   - No policy changes; the existing participant update policy covers writing
     the new column. Grants extended to include it.
*/

ALTER TABLE calls ADD COLUMN IF NOT EXISTS first_accepted_at timestamptz;

GRANT UPDATE (status, answer, answered_at, ended_at, first_accepted_at) ON calls TO authenticated;
