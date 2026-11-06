/*
# Add delivery receipts to conversation read state

1. Modified Tables
- `conversation_read_state`: new nullable column `last_delivered_at` (timestamptz).
  Records the latest moment a member's app received messages for that conversation.

2. Purpose
- Lets a sender tell "Sent" (saved on the server) apart from "Delivered" (received by the other person's app) and "Read".

3. Security
- No new table, so no new policies or grants are needed. The existing owner-only policies on this table already cover the new column.

4. Notes
- Existing rows are unchanged; the new column starts empty (treated as "not delivered yet").
*/

ALTER TABLE conversation_read_state ADD COLUMN IF NOT EXISTS last_delivered_at timestamptz;
