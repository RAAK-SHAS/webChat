/*
# Fix creator membership insertion check

1. Problem
   The membership INSERT policy checked conversations through a normal table query.
   Because conversations is also protected by membership RLS, that nested check could not
   reliably see a newly created conversation before its first member was inserted.

2. Changes
   - Add a server-side `is_conversation_creator` helper.
   - Use it in the conversation_members INSERT policy.

3. Security
   - The helper is SECURITY DEFINER with a fixed search_path.
   - It is callable only by authenticated users.
   - A user may add another member only to a conversation they created.
   - Existing data and table structure are unchanged.
*/

CREATE OR REPLACE FUNCTION public.is_conversation_creator(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND c.created_by = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_conversation_creator(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_conversation_creator(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_conversation_creator(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "cm_insert_own" ON conversation_members;
CREATE POLICY "cm_insert_own" ON conversation_members
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR public.is_conversation_creator(conversation_members.conversation_id, auth.uid())
  );
