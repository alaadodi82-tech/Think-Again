/*
# Part 4: user-scoped storage policies for the private textbooks bucket

- Replaces the shared 'textbooks_upload/read/remove' policies (bucket-wide access) with
  per-user folder policies: each student can only touch objects under `{their uid}/`.
- Bucket stays private; logged-out users can do nothing with stored files.
- File size limit set to 50 MB to match the app's validation.
- Idempotent.
*/
update storage.buckets set file_size_limit = 52428800 where id = 'textbooks';

drop policy if exists "textbooks_upload" on storage.objects;
drop policy if exists "textbooks_read" on storage.objects;
drop policy if exists "textbooks_remove" on storage.objects;

create policy "own_folder_upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'textbooks'::text and (storage.foldername(name))[1] = auth.uid()::text);

create policy "own_folder_read" on storage.objects for select to authenticated
  using (bucket_id = 'textbooks'::text and (storage.foldername(name))[1] = auth.uid()::text);

create policy "own_folder_remove" on storage.objects for delete to authenticated
  using (bucket_id = 'textbooks'::text and (storage.foldername(name))[1] = auth.uid()::text);
