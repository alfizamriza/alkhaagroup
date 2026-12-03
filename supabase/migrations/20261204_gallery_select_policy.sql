-- 2026-12-04: allow active users to SELECT/list objects in the public "gallery" bucket.
-- Needed so storage.remove() can delete files (delete requires SELECT + DELETE on storage.objects).
-- Deleting stays Super Admin only via "gallery_delete". Applied in SQL Editor on 2026-12-04.
create policy "gallery_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'gallery' and public.app_role() is not null);
