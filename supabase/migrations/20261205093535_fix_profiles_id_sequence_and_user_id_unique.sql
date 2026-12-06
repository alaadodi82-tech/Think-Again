/*
# Fix profile creation failures ("Couldn't create your profile")

1. Root cause
- `thinkagain_profiles.id` is an integer primary key whose default was the
  constant `1` (a leftover from the original single-tenant row). Every new
  profile insert (e.g. a first-time Google sign-in) tried to reuse id = 1,
  violated the primary key, and the insert failed.

2. Changes
- Add a proper number sequence and set `id` to draw from it, so each new
  profile gets the next free number (existing rows keep their ids and data).
- Add a unique constraint on `user_id` so each account owns exactly one
  profile and the app can save profiles safely with an upsert.

3. Security
- No policy changes: all existing owner-scoped RLS policies stay as they are.
- No data is deleted or modified; only defaults and constraints change.
*/

CREATE SEQUENCE IF NOT EXISTS thinkagain_profiles_id_seq
  OWNED BY thinkagain_profiles.id;

SELECT setval(
  'thinkagain_profiles_id_seq',
  GREATEST((SELECT COALESCE(MAX(id), 0) FROM thinkagain_profiles), 1) + 1,
  false
);

ALTER TABLE thinkagain_profiles
  ALTER COLUMN id SET DEFAULT nextval('thinkagain_profiles_id_seq');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'thinkagain_profiles_user_id_key'
  ) THEN
    ALTER TABLE thinkagain_profiles
      ADD CONSTRAINT thinkagain_profiles_user_id_key UNIQUE (user_id);
  END IF;
END $$;
