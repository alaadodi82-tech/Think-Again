/*
# Add last-read page to textbooks

1. Modified Tables
- `textbooks`: new column `last_page` (integer, not null, default 1) — remembers which page the student last viewed so reopening a book returns to the same place.
2. Security
- No policy changes: the column is covered by the existing anon/authenticated SELECT/UPDATE grants and RLS policies on `textbooks`.
3. Notes
- Idempotent via `IF NOT EXISTS`; safe to re-run.
*/

ALTER TABLE textbooks ADD COLUMN IF NOT EXISTS last_page integer NOT NULL DEFAULT 1;
