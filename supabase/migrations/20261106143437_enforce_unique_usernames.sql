/*
# Enforce unique, case-insensitive usernames

1. Modified Tables
- `profiles`: usernames must now be unique regardless of letter case, and must follow a fixed format.

2. New Rules
- Unique index on lower(username): "Trex" and "trex" can no longer both exist.
- Format check: 3 to 20 characters, lowercase letters, digits and underscores only.

3. Existing Data
- No rows are changed or removed. All current usernames already match the format and are unique, so the constraints apply cleanly.

4. Security
- No policy changes. Existing rules still let each user update only their own profile.
- Users can read profiles (including usernames) as before, which is needed to check availability and find people by username.

5. Notes
- The older case-sensitive unique index is kept as-is; it is redundant but harmless.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_username_format' AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE profiles ADD CONSTRAINT profiles_username_format CHECK (username ~ '^[a-z0-9_]{3,20}$');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_key ON profiles (lower(username));
