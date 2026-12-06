/*
# Persist student-generated learning artifacts

1. Background
- Students can now type ANY topic and ask ThinkAgain to generate a Learning Map
  (concept map or checklist) or a Virtual Laboratory simulation. These generated
  artifacts must be saved so students can revisit them later. Single-tenant demo
  app (no sign-in UI): data is intentionally shared, anon-key frontend.

2. New Tables
- `generated_maps`
  - `id` (uuid, primary key)
  - `topic` (text) — the topic the student entered.
  - `mode` (text) — 'concept-map' | 'checklist'.
  - `grade` (text) — student grade at generation time.
  - `curriculum` (text) — curriculum at generation time.
  - `payload` (jsonb) — the full generated structure (nodes/checklist items).
  - `created_at` (timestamp).
- `generated_experiments`
  - `id` (uuid, primary key)
  - `topic` (text) — the topic the student entered.
  - `subject` (text) — detected subject.
  - `difficulty` (text) — chosen difficulty.
  - `grade` (text), `curriculum` (text) — student context at generation time.
  - `payload` (jsonb) — the full generated simulation spec.
  - `created_at` (timestamp).

3. Security
- Enable RLS on both tables.
- Grant SELECT/INSERT/DELETE to `anon` + `authenticated` (guest demo app,
  intentionally shared data; no UPDATE needed — artifacts are regenerated, not
  edited; checklist progress lives in the payload via delete + re-insert).
- Policies allow anon + authenticated CRUD on both tables.

4. Notes
- Payload is jsonb so the generator can evolve its shape without migrations.
*/
CREATE TABLE IF NOT EXISTS generated_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic text NOT NULL,
  mode text NOT NULL,
  grade text NOT NULL DEFAULT '',
  curriculum text NOT NULL DEFAULT '',
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS generated_experiments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic text NOT NULL,
  subject text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT '',
  grade text NOT NULL DEFAULT '',
  curriculum text NOT NULL DEFAULT '',
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE generated_maps ENABLE ROW LEVEL SECURITY;
ALTER TABLE generated_experiments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON generated_maps TO anon, authenticated;
GRANT SELECT, INSERT, DELETE ON generated_experiments TO anon, authenticated;

DROP POLICY IF EXISTS "guest_maps_read" ON generated_maps;
CREATE POLICY "guest_maps_read" ON generated_maps
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "guest_maps_insert" ON generated_maps;
CREATE POLICY "guest_maps_insert" ON generated_maps
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "guest_maps_delete" ON generated_maps;
CREATE POLICY "guest_maps_delete" ON generated_maps
FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "guest_exp_read" ON generated_experiments;
CREATE POLICY "guest_exp_read" ON generated_experiments
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "guest_exp_insert" ON generated_experiments;
CREATE POLICY "guest_exp_insert" ON generated_experiments
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "guest_exp_delete" ON generated_experiments;
CREATE POLICY "guest_exp_delete" ON generated_experiments
FOR DELETE TO anon, authenticated USING (true);