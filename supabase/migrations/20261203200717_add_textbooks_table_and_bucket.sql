/*
# Textbook uploads: metadata table + private storage-backed records

1. Background
- Students upload PDF textbooks. Files are stored in the private storage
  bucket `textbooks`; metadata (title, subject, processing state, extracted
  chapter headings) is stored here so the library can list and restore books
  after refresh or re-login.

2. New Tables
- `textbooks`
  - `id` (uuid, primary key)
  - `title` (text) — file name or book title.
  - `subject` (text) — subject label chosen/auto-detected.
  - `grade` (text) — student grade at upload time.
  - `curriculum` (text) — curriculum at upload time.
  - `size_bytes` (bigint) — uploaded file size.
  - `storage_path` (text) — path of the PDF inside the `textbooks` bucket.
  - `upload_status` (text) — 'uploaded' | 'failed' (only rows that reached
    storage exist at all; failed inserts are rolled back client-side).
  - `process_status` (text) — 'queued' | 'processing' | 'ready' | 'failed'.
  - `process_error` (text) — reason when processing fails.
  - `chapters` (int) — number of detected chapters/sections (0 until parsed).
  - `chapter_names` (jsonb) — extracted chapter/heading names.
  - `content_chars` (int) — how much text was successfully extracted.
  - `created_at` (timestamp).

3. Security
- Enable RLS. This is a single-tenant demo app without a sign-in UI: policies
  allow `anon` + `authenticated` full CRUD on the metadata table, mirroring the
  existing shared-data model. Storage: `textbooks` bucket is PRIVATE — PDFs are
  readable only via short-lived signed URLs. Object policies allow anon +
  authenticated insert/delete (upload/remove) and read is granted only so
  signed-URL creation can be performed; the bucket remains non-public.

4. Notes
- No destructive changes to existing tables.
*/
CREATE TABLE IF NOT EXISTS textbooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subject text NOT NULL DEFAULT 'General',
  grade text NOT NULL DEFAULT '',
  curriculum text NOT NULL DEFAULT '',
  size_bytes bigint NOT NULL DEFAULT 0,
  storage_path text NOT NULL,
  upload_status text NOT NULL DEFAULT 'uploaded',
  process_status text NOT NULL DEFAULT 'queued',
  process_error text,
  chapters int NOT NULL DEFAULT 0,
  chapter_names jsonb NOT NULL DEFAULT '[]'::jsonb,
  content_chars int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE textbooks ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON textbooks TO anon, authenticated;

DROP POLICY IF EXISTS "guest_textbooks_read" ON textbooks;
CREATE POLICY "guest_textbooks_read" ON textbooks
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "guest_textbooks_insert" ON textbooks;
CREATE POLICY "guest_textbooks_insert" ON textbooks
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "guest_textbooks_update" ON textbooks;
CREATE POLICY "guest_textbooks_update" ON textbooks
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "guest_textbooks_delete" ON textbooks;
CREATE POLICY "guest_textbooks_delete" ON textbooks
FOR DELETE TO anon, authenticated USING (true);

INSERT INTO storage.buckets (id, name, public)
VALUES ('textbooks', 'textbooks', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "textbooks_upload" ON storage.objects;
CREATE POLICY "textbooks_upload" ON storage.objects
FOR INSERT TO anon, authenticated
WITH CHECK (bucket_id = 'textbooks');

DROP POLICY IF EXISTS "textbooks_remove" ON storage.objects;
CREATE POLICY "textbooks_remove" ON storage.objects
FOR DELETE TO anon, authenticated
USING (bucket_id = 'textbooks');

DROP POLICY IF EXISTS "textbooks_read" ON storage.objects;
CREATE POLICY "textbooks_read" ON storage.objects
FOR SELECT TO anon, authenticated
USING (bucket_id = 'textbooks');