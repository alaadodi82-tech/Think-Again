/*
# Part 3: owner-scoped RLS replacing guest access

- Drops every guest (anon) policy on the four data tables.
- Creates authenticated-only policies with ownership checks (auth.uid() = user_id).
- After this migration, logged-out visitors can read/write nothing; every student sees
  only their own rows.
- Idempotent (drop-if-exists before each create).
*/

-- activities
drop policy if exists "guest_read_activities" on thinkagain_activities;
drop policy if exists "guest_insert_activities" on thinkagain_activities;
drop policy if exists "guest_update_activities" on thinkagain_activities;
drop policy if exists "guest_delete_activities" on thinkagain_activities;
drop policy if exists "auth_select_activities" on thinkagain_activities;
create policy "auth_select_activities" on thinkagain_activities for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "auth_insert_own_activities" on thinkagain_activities;
create policy "auth_insert_own_activities" on thinkagain_activities for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "auth_delete_own_activities" on thinkagain_activities;
create policy "auth_delete_own_activities" on thinkagain_activities for delete to authenticated
  using (auth.uid() = user_id);

-- profiles
drop policy if exists "guest_read_profile" on thinkagain_profiles;
drop policy if exists "guest_insert_profile" on thinkagain_profiles;
drop policy if exists "guest_update_profile" on thinkagain_profiles;
drop policy if exists "auth_select_profile" on thinkagain_profiles;
create policy "auth_select_profile" on thinkagain_profiles for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "auth_insert_own_profile" on thinkagain_profiles;
create policy "auth_insert_own_profile" on thinkagain_profiles for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "auth_update_own_profile" on thinkagain_profiles;
create policy "auth_update_own_profile" on thinkagain_profiles for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- generated maps
drop policy if exists "guest_maps_read" on generated_maps;
drop policy if exists "guest_maps_insert" on generated_maps;
drop policy if exists "guest_maps_delete" on generated_maps;
drop policy if exists "auth_select_maps" on generated_maps;
create policy "auth_select_maps" on generated_maps for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "auth_insert_own_maps" on generated_maps;
create policy "auth_insert_own_maps" on generated_maps for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "auth_delete_own_maps" on generated_maps;
create policy "auth_delete_own_maps" on generated_maps for delete to authenticated
  using (auth.uid() = user_id);

-- generated experiments
drop policy if exists "guest_exp_read" on generated_experiments;
drop policy if exists "guest_exp_insert" on generated_experiments;
drop policy if exists "guest_exp_delete" on generated_experiments;
drop policy if exists "auth_select_experiments" on generated_experiments;
create policy "auth_select_experiments" on generated_experiments for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "auth_insert_own_experiments" on generated_experiments;
create policy "auth_insert_own_experiments" on generated_experiments for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "auth_delete_own_experiments" on generated_experiments;
create policy "auth_delete_own_experiments" on generated_experiments for delete to authenticated
  using (auth.uid() = user_id);

-- textbooks
drop policy if exists "guest_textbooks_read" on textbooks;
drop policy if exists "guest_textbooks_insert" on textbooks;
drop policy if exists "guest_textbooks_update" on textbooks;
drop policy if exists "guest_textbooks_delete" on textbooks;
drop policy if exists "auth_select_textbooks" on textbooks;
create policy "auth_select_textbooks" on textbooks for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "auth_insert_own_textbooks" on textbooks;
create policy "auth_insert_own_textbooks" on textbooks for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "auth_update_own_textbooks" on textbooks;
create policy "auth_update_own_textbooks" on textbooks for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "auth_delete_own_textbooks" on textbooks;
create policy "auth_delete_own_textbooks" on textbooks for delete to authenticated
  using (auth.uid() = user_id);

-- tighten grants: anon no longer needs table access
revoke all on thinkagain_profiles from anon;
revoke all on thinkagain_activities from anon;
revoke all on generated_maps from anon;
revoke all on generated_experiments from anon;
revoke all on textbooks from anon;
revoke all on doc_chunks from anon;
