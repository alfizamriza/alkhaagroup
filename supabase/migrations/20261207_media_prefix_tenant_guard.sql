-- Tahap 4 Bagian A: private "media" bucket per path prefix (read + upload), tenant write guard.
-- Only TIGHTENS access. No policy is loosened. Commission and room-status triggers are NOT changed.
-- Run once in the Supabase SQL Editor, then regenerate types.
--
-- Barber features keep working: payment proofs (barber/proofs/...) and receipts (barber/receipts/...)
-- are under barber/, which the kasir can still read and upload.

begin;

-- ---------- 1. Storage "media": read and upload per prefix ----------
-- super_admin: everything; kasir_barber: barber/...; admin_kost: kost/... (tenant KTP, contracts).
drop policy if exists "media_read" on storage.objects;
create policy "media_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'media'
    and (
      public.app_role() = 'super_admin'
      or (public.app_role() = 'kasir_barber' and name like 'barber/%')
      or (public.app_role() = 'admin_kost' and name like 'kost/%')
    )
  );

-- Same rule as 20261206 (re-created so both policies read side by side).
drop policy if exists "media_insert" on storage.objects;
create policy "media_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'media'
    and (
      public.app_role() = 'super_admin'
      or (public.app_role() = 'kasir_barber' and name like 'barber/%')
      or (public.app_role() = 'admin_kost' and name like 'kost/%')
    )
  );

-- ---------- 2. Tenants ----------
alter table public.tenants
  add constraint tenants_end_date_when_done check (status = 'aktif' or end_date is not null);

drop policy if exists "tenants_kost_insert" on public.tenants;
create policy "tenants_kost_insert" on public.tenants
  for insert to authenticated
  with check (public.app_role() = 'admin_kost' and created_by = auth.uid());

-- Tenants: keep room status and history consistent (all roles). sync_room_status() is unchanged.
-- Insert: new tenant must be 'aktif' and the room active and 'kosong'.
-- Update: room_id cannot change (end the tenant, then add a new one); 'selesai' cannot become 'aktif'.
create or replace function public.guard_tenant_write()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_active boolean;
  v_status public.room_status;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'aktif' then
      raise exception 'Penghuni baru harus berstatus aktif';
    end if;
    select is_active, status into v_active, v_status from rooms where id = new.room_id for update;
    if not found or not v_active then
      raise exception 'Kamar tidak ditemukan atau nonaktif';
    end if;
    if v_status <> 'kosong' then
      raise exception 'Kamar tidak kosong (status: %)', v_status;
    end if;
  else
    if new.room_id is distinct from old.room_id then
      raise exception 'Kamar penghuni tidak bisa dipindah. Akhiri penghuni, lalu tambahkan penghuni baru di kamar lain';
    end if;
    if old.status = 'selesai' and new.status = 'aktif' then
      raise exception 'Penghuni yang sudah selesai tidak bisa diaktifkan lagi';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_guard_tenant_write
  before insert or update on public.tenants
  for each row execute function public.guard_tenant_write();

-- ---------- 3. media_files (admin kost): only kost paths ----------
drop policy if exists "media_kost_insert" on public.media_files;
create policy "media_kost_insert" on public.media_files
  for insert to authenticated
  with check (
    public.app_role() = 'admin_kost'
    and business = 'kost'
    and uploaded_by = auth.uid()
    and storage_path like 'kost/%'
  );

commit;
