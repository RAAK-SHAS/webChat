/*
# Allow ICE candidate signals

1. Purpose
   Group call devices also exchange network routing candidates while
   connecting, not just offers and answers. The call_signals kind check only
   allowed 'offer' and 'answer', so candidate messages would be rejected.

2. Modified tables
   - `call_signals`: the `kind` check now also allows 'ice' (network candidate
     messages).

3. Security
   - No policy changes; the existing recipient-only SELECT and sender-only
     INSERT rules apply to 'ice' rows like any other.
*/

ALTER TABLE call_signals DROP CONSTRAINT call_signals_kind_check;
ALTER TABLE call_signals ADD CONSTRAINT call_signals_kind_check
  CHECK (kind IN ('offer', 'answer', 'ice'));
