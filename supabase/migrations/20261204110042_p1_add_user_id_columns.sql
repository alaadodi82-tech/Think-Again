/*
# Part 1: add per-user owner columns

- Adds `user_id uuid default auth.uid()` to every data table (nullable first).
- Backfills legacy shared rows with a nil UUID (legacy demo data, unused by the app).
- Tightens to NOT NULL after backfill.
- Adds indexes on user_id. Idempotent.
*/
alter table thinkagain_profiles add column if not exists user_id uuid default auth.uid();
alter table thinkagain_activities add column if not exists user_id uuid default auth.uid();
alter table generated_maps add column if not exists user_id uuid default auth.uid();
alter table generated_experiments add column if not exists user_id uuid default auth.uid();
alter table textbooks add column if not exists user_id uuid default auth.uid();

do $$
declare
  nil uuid := '00000000-0000-0000-0000-000000000000'::uuid;
begin
  update thinkagain_profiles set user_id = nil where user_id is null;
  update thinkagain_activities set user_id = nil where user_id is null;
  update generated_maps set user_id = nil where user_id is null;
  update generated_experiments set user_id = nil where user_id is null;
  update textbooks set user_id = nil where user_id is null;
end $$;

alter table thinkagain_profiles alter column user_id set not null;
alter table thinkagain_activities alter column user_id set not null;
alter table generated_maps alter column user_id set not null;
alter table generated_experiments alter column user_id set not null;
alter table textbooks alter column user_id set not null;

create index if not exists idx_activities_user on thinkagain_activities (user_id);
create index if not exists idx_textbooks_user on textbooks (user_id);
