-- Tahap 3 Bagian B: booking status, booking -> transaction, expenses, gallery
-- Only TIGHTENS access. No policy is loosened. Commission trigger prepare_transaction_item() is NOT changed.
-- Run once in the Supabase SQL Editor, then regenerate types.

begin;

-- ---------- 1. Booking: kasir no longer updates the table directly ----------
drop policy if exists "bookings_kasir_update" on public.bookings;

-- One transaction belongs to at most one booking.
create unique index if not exists bookings_transaction_id_key
  on public.bookings (transaction_id) where transaction_id is not null;

-- Kasir and Super Admin change ONLY the status of a booking, along allowed transitions.
create or replace function public.set_booking_status(p_booking_id uuid, p_status public.booking_status)
returns public.booking_status
language plpgsql security definer
set search_path = public
as $$
declare
  v_current public.booking_status;
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;

  select status into v_current from bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Booking tidak ditemukan';
  end if;

  if not (
       (v_current = 'menunggu'     and p_status in ('dikonfirmasi', 'ditolak', 'batal'))
    or (v_current = 'dikonfirmasi' and p_status in ('selesai', 'batal'))
  ) then
    raise exception 'Status booking tidak bisa diubah dari % ke %', v_current, p_status;
  end if;

  update bookings set status = p_status where id = p_booking_id;
  return p_status;
end;
$$;

-- Links a booking to a kasir transaction. Only succeeds inside the SAME database transaction that
-- created the barber transaction (created_by = caller, created_at = now()), i.e. from
-- create_barber_transaction(); a direct call is a separate transaction and fails.
create or replace function public.link_booking_transaction(p_booking_id uuid, p_transaction_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_status public.booking_status;
  v_trx    uuid;
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;

  if not exists (
    select 1 from barber_transactions t
    where t.id = p_transaction_id and t.created_by = auth.uid() and t.created_at = now()
  ) then
    raise exception 'Transaksi tidak valid untuk booking ini';
  end if;

  if exists (select 1 from bookings where transaction_id = p_transaction_id) then
    raise exception 'Transaksi ini sudah terhubung ke booking lain';
  end if;

  select status, transaction_id into v_status, v_trx from bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Booking tidak ditemukan';
  end if;
  if v_trx is not null then
    raise exception 'Booking sudah dijadikan transaksi';
  end if;
  if v_status in ('ditolak', 'batal') then
    raise exception 'Booking yang ditolak atau dibatalkan tidak bisa dijadikan transaksi';
  end if;

  update bookings set transaction_id = p_transaction_id, status = 'selesai' where id = p_booking_id;
  update barber_transactions set booking_id = p_booking_id where id = p_transaction_id;
end;
$$;

revoke execute on function public.set_booking_status(uuid, public.booking_status) from public, anon;
grant execute on function public.set_booking_status(uuid, public.booking_status) to authenticated;
revoke execute on function public.link_booking_transaction(uuid, uuid) from public, anon;
grant execute on function public.link_booking_transaction(uuid, uuid) to authenticated;

-- ---------- 2. create_barber_transaction: new optional p_booking_id ----------
-- A new parameter creates a new function signature, so the old one is dropped first.
drop function if exists public.create_barber_transaction(uuid, uuid, text, jsonb, text);

create or replace function public.create_barber_transaction(
  p_barber_id         uuid,
  p_payment_method_id uuid,
  p_customer_name     text,
  p_items             jsonb,
  p_proof_path        text default null,
  p_booking_id        uuid default null
)
returns jsonb
language plpgsql security invoker
set search_path = public
as $$
declare
  v_id       uuid;
  v_item     jsonb;
  v_service  public.services%rowtype;
  v_requires boolean;
  v_proof    text := nullif(btrim(p_proof_path), '');
  v_name     text := nullif(btrim(p_customer_name), '');
  v_qty      int;
  v_price    numeric;
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;

  if not exists (select 1 from barbers_pick where id = p_barber_id and is_active) then
    raise exception 'Tukang cukur tidak ditemukan atau nonaktif';
  end if;

  select requires_proof into v_requires
  from payment_methods where id = p_payment_method_id and is_active;
  if not found then
    raise exception 'Metode bayar tidak valid';
  end if;

  if v_requires and v_proof is null then
    raise exception 'Bukti pembayaran wajib untuk metode ini';
  end if;

  if v_proof is not null then
    if v_proof !~ ('^barber/proofs/' || auth.uid()::text || '/[0-9a-f-]{36}\.webp$') then
      raise exception 'Path bukti pembayaran tidak valid';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'media' and name = v_proof) then
      raise exception 'File bukti pembayaran tidak ditemukan';
    end if;
  end if;

  if v_name is not null and char_length(v_name) > 80 then
    raise exception 'Nama pelanggan maksimal 80 karakter';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang masih kosong';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception 'Maksimal 30 item per transaksi';
  end if;

  -- 1) header first (CLAUDE.md rule 4)
  insert into barber_transactions (barber_id, payment_method_id, customer_name, proof_path)
  values (p_barber_id, p_payment_method_id, v_name, v_proof)
  returning id into v_id;

  -- 2) then items; price/commission/total are set by the existing triggers
  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_service
    from services where id = (v_item->>'service_id')::uuid and is_active;
    if not found then
      raise exception 'Layanan tidak tersedia';
    end if;

    v_qty := coalesce((v_item->>'qty')::int, 1);
    if v_qty < 1 or v_qty > 99 then
      raise exception 'Jumlah layanan harus 1 sampai 99';
    end if;

    v_price := null;  -- non-flexible: the trigger forces the catalog price
    if v_service.is_flexible_price and v_item ? 'price' and v_item->>'price' is not null then
      v_price := (v_item->>'price')::numeric;
      if v_price <= 0 or v_price > 9999999999 then
        raise exception 'Harga % tidak valid', v_service.name;
      end if;
    end if;

    insert into transaction_items (transaction_id, service_id, qty, price)
    values (v_id, v_service.id, v_qty, v_price);
  end loop;

  -- 3) optional: link the booking (status -> selesai) in this same database transaction
  if p_booking_id is not null then
    perform public.link_booking_transaction(p_booking_id, v_id);
  end if;

  return jsonb_build_object(
    'id', v_id,
    'total', (select total from barber_transactions where id = v_id)
  );
end;
$$;

revoke execute on function public.create_barber_transaction(uuid, uuid, text, jsonb, text, uuid) from public, anon;
grant execute on function public.create_barber_transaction(uuid, uuid, text, jsonb, text, uuid) to authenticated;

-- ---------- 3. Expenses: category of the same business, own receipt path, date window ----------
drop policy if exists "expenses_kasir_insert" on public.expenses;
create policy "expenses_kasir_insert" on public.expenses
  for insert to authenticated
  with check (
    public.app_role() = 'kasir_barber'
    and business = 'barber'
    and created_by = auth.uid()
    and exists (
      select 1 from public.expense_categories c
      where c.id = category_id and c.business = 'barber' and c.is_active
    )
    and (receipt_path is null or receipt_path like ('barber/receipts/' || auth.uid()::text || '/%'))
    and expense_date <= public.today_wib()
    and expense_date >= public.today_wib() - 7
  );

drop policy if exists "expenses_kost_insert" on public.expenses;
create policy "expenses_kost_insert" on public.expenses
  for insert to authenticated
  with check (
    public.app_role() = 'admin_kost'
    and business = 'kost'
    and created_by = auth.uid()
    and exists (
      select 1 from public.expense_categories c
      where c.id = category_id and c.business = 'kost' and c.is_active
    )
    and (receipt_path is null or receipt_path like ('kost/receipts/' || auth.uid()::text || '/%'))
    and expense_date <= public.today_wib()
    and expense_date >= public.today_wib() - 7
  );

-- ---------- 4. media_files (kasir): only barber paths ----------
drop policy if exists "media_kasir_insert" on public.media_files;
create policy "media_kasir_insert" on public.media_files
  for insert to authenticated
  with check (
    public.app_role() = 'kasir_barber'
    and business = 'barber'
    and uploaded_by = auth.uid()
    and storage_path like 'barber/%'
  );

-- ---------- 5. Storage uploads per prefix (super_admin: any; kasir: barber/; admin kost: kost/) ----------
drop policy if exists "gallery_insert" on storage.objects;
create policy "gallery_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'gallery'
    and (
      public.app_role() = 'super_admin'
      or (public.app_role() = 'kasir_barber' and name like 'barber/%')
      or (public.app_role() = 'admin_kost' and name like 'kost/%')
    )
  );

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

commit;
