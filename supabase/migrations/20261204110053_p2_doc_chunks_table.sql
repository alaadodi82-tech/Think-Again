/*
# Part 2: doc_chunks table for PDF-grounded AI features

- New table `doc_chunks`: extracted textbook text in searchable chunks.
  Columns: id (uuid pk), user_id (uuid, default auth.uid()), textbook_id (uuid),
  chunk_index (int), page_start/page_end (int), chapter (text), content (text), created_at.
  Unique (textbook_id, chunk_index) prevents duplicate chunks on re-processing.
- RLS enabled, owner-scoped policies for authenticated only.
- Grants: select/insert/delete for authenticated.
- Idempotent.
*/
create table if not exists doc_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  textbook_id uuid not null,
  chunk_index integer not null,
  page_start integer not null,
  page_end integer not null,
  chapter text,
  content text not null,
  created_at timestamptz not null default now(),
  constraint doc_chunks_unique unique (textbook_id, chunk_index)
);
create index if not exists idx_chunks_textbook on doc_chunks (textbook_id);

alter table doc_chunks enable row level security;
grant select, insert, delete on doc_chunks to authenticated;

drop policy if exists "chunks_select_own" on doc_chunks;
create policy "chunks_select_own" on doc_chunks for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "chunks_insert_own" on doc_chunks;
create policy "chunks_insert_own" on doc_chunks for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "chunks_delete_own" on doc_chunks;
create policy "chunks_delete_own" on doc_chunks for delete to authenticated
  using (auth.uid() = user_id);
