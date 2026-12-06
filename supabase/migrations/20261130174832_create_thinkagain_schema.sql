/*
# ThinkAgain core schema (profiles + activities)

1. Background
- ThinkAgain is a single-user demo learning platform. A demo student profile
  powers personalization. No email/password sign-in UI is used; the whole app
  runs on the anon key (guest access).

2. New Tables
- `thinkagain_profiles`
  - `id` (int, primary key) — fixed row id = 1, the demo student.
  - `full_name` (text) — display name of the student.
  - `nickname` (text) — short name used in greetings.
  - `age` (int) — student age.
  - `grade` (text) — grade/year label, e.g. "Grade 9".
  - `country` (text) — country of study.
  - `curriculum` (text) — curriculum, e.g. "British Curriculum / IGCSE".
  - `subjects` (text[]) — subjects the student is studying.
  - `language` (text) — interface language ("en" | "ar").
  - `focus_mode` (boolean) — Focus Mode (true) vs Playful Mode (false).
  - `theme` (text) — "dark" | "light".
  - `email_notifications` (boolean) — email notification preference.
  - `product_updates` (boolean) — product update notification preference.
  - `avatar_color` (text) — avatar gradient token.
  - `created_at`, `updated_at` (timestamps).
- `thinkagain_activities`
  - `id` (uuid, primary key) — activity record.
  - `kind` (text) — activity type: lesson | quiz | experiment | detective | teachback | revision | achievement.
  - `title` (text) — human-readable activity description.
  - `subject` (text) — related subject, optional.
  - `score` (int) — percentage score, optional.
  - `created_at` (timestamp).

3. Security
- Enable RLS on both tables.
- Grant SELECT/INSERT/UPDATE on profiles (no DELETE: profile is not removable),
  and full CRUD on activities, to `anon` + `authenticated` (guest demo app,
  intentionally public data, no auth UI in this project).
- Policies use `USING/ WITH CHECK (true)` because the demo dataset is shared.

4. Seed
- Insert the demo profile row (id = 1) if missing; seed a few starter activity
  rows so the dashboard and progress pages look alive on first visit.
*/

CREATE TABLE IF NOT EXISTS thinkagain_profiles (
  id int PRIMARY KEY DEFAULT 1,
  full_name text NOT NULL DEFAULT 'Layla Hassan',
  nickname text NOT NULL DEFAULT 'Layla',
  age int NOT NULL DEFAULT 15,
  grade text NOT NULL DEFAULT 'Grade 9',
  country text NOT NULL DEFAULT 'Saudi Arabia',
  curriculum text NOT NULL DEFAULT 'British Curriculum / IGCSE',
  subjects text[] NOT NULL DEFAULT ARRAY['Physics', 'Biology', 'Chemistry', 'Mathematics'],
  language text NOT NULL DEFAULT 'en',
  focus_mode boolean NOT NULL DEFAULT false,
  theme text NOT NULL DEFAULT 'dark',
  email_notifications boolean NOT NULL DEFAULT true,
  product_updates boolean NOT NULL DEFAULT false,
  avatar_color text NOT NULL DEFAULT 'violet',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS thinkagain_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  title text NOT NULL,
  subject text,
  score int,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE thinkagain_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE thinkagain_activities ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON thinkagain_profiles TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON thinkagain_activities TO anon, authenticated;

DROP POLICY IF EXISTS "guest_read_profile" ON thinkagain_profiles;
CREATE POLICY "guest_read_profile" ON thinkagain_profiles
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "guest_insert_profile" ON thinkagain_profiles;
CREATE POLICY "guest_insert_profile" ON thinkagain_profiles
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "guest_update_profile" ON thinkagain_profiles;
CREATE POLICY "guest_update_profile" ON thinkagain_profiles
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "guest_read_activities" ON thinkagain_activities;
CREATE POLICY "guest_read_activities" ON thinkagain_activities
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "guest_insert_activities" ON thinkagain_activities;
CREATE POLICY "guest_insert_activities" ON thinkagain_activities
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "guest_update_activities" ON thinkagain_activities;
CREATE POLICY "guest_update_activities" ON thinkagain_activities
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "guest_delete_activities" ON thinkagain_activities;
CREATE POLICY "guest_delete_activities" ON thinkagain_activities
FOR DELETE TO anon, authenticated USING (true);

INSERT INTO thinkagain_profiles (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO thinkagain_activities (kind, title, subject, score, created_at)
SELECT v.kind, v.title, v.subject, v.score, now() - (v.hours_ago || ' hours')::interval
FROM (VALUES
  ('quiz', 'Completed quiz: Newtons Laws of Motion', 'Physics', 86, 3),
  ('lesson', 'Studied lesson: Photosynthesis light reactions', 'Biology', NULL, 7),
  ('detective', 'Caught 3 of 4 planted mistakes: Cell Division', 'Biology', 75, 26),
  ('experiment', 'Finished experiment: Titration of vinegar', 'Chemistry', NULL, 30),
  ('lesson', 'Studied lesson: Algebraic fractions', 'Mathematics', NULL, 50),
  ('revision', 'Revision session: Electromagnetic spectrum', 'Physics', NULL, 72),
  ('quiz', 'Completed exam-style practice: Chemical Bonding', 'Chemistry', 92, 96),
  ('teachback', 'Teach-Back explained: The Water Cycle', 'Biology', 88, 120)
) AS v(kind, title, subject, score, hours_ago)
WHERE NOT EXISTS (SELECT 1 FROM thinkagain_activities);