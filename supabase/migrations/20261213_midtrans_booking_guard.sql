-- Midtrans QRIS, part 2 (run after 20261212_midtrans_qris.sql)
-- 1. rent_payments: guard trigger rejects a payment method that has a gateway (QRIS Midtrans is
--    for the barber kasir only). A trigger, not a policy change: RLS stays as it is.
-- 2. midtrans_payments.booking_id: the booking chosen at charge time. finalize takes it from the
--    row; create_barber_transaction requires p_booking_id = the row value.

-- ---------- 1. rent_payments: no gateway method ----------
create or replace function public.guard_rent_payment_method()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.payment_method_id is not null and exists (
    select 1 from payment_methods where id = new.payment_method_id and gateway is not null
  ) then
    raise exception 'Metode QRIS (Midtrans) hanya untuk kasir barber' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_rent_payment_method() from public, anon, authenticated;

drop trigger if exists trg_guard_rent_payment_method on public.rent_payments;
create trigger trg_guard_rent_payment_method
  before insert or update of payment_method_id on public.rent_payments
  for each row execute function public.guard_rent_payment_method();

-- ---------- 2. midtrans_payments.booking_id ----------
alter table public.midtrans_payments
  add column if not exists booking_id uuid references public.bookings(id) on delete set null;

create index if not exists midtrans_payments_booking_idx on public.midtrans_payments (booking_id) where booking_id is not null;

-- create_barber_transaction: same signature and grants; two changes marked in the body
-- (booking must equal the order row; a paid order is saved even if its booking can no longer link).
create or replace function public.create_barber_transaction(
  p_barber_id         uuid,
  p_payment_method_id uuid,
  p_customer_name     text,
  p_items             jsonb,
  p_proof_path        text default null,
  p_booking_id        uuid default null,
  p_midtrans_order_id text default null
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
  v_gateway  text;
  v_mp       public.midtrans_payments%rowtype;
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

  select requires_proof, gateway into v_requires, v_gateway
  from payment_methods where id = p_payment_method_id and is_active;
  if not found then
    raise exception 'Metode bayar tidak valid';
  end if;

  if p_midtrans_order_id is null then
    -- Unchanged path. The Midtrans method needs a paid order (below).
    if v_gateway is not null then
      raise exception 'Metode ini hanya untuk pembayaran QRIS Midtrans yang sudah lunas';
    end if;
    if v_requires and v_proof is null then
      raise exception 'Bukti pembayaran wajib untuk metode ini';
    end if;
  else
    select * into v_mp from midtrans_payments where order_id = p_midtrans_order_id;  -- RLS: own rows / SA
    if not found or v_mp.created_by is distinct from auth.uid() then
      raise exception 'Pembayaran QRIS tidak ditemukan' using errcode = '42501';
    end if;
    if v_mp.status <> 'settlement' then
      raise exception 'Pembayaran QRIS belum lunas';
    end if;
    if v_mp.finalized_at is not null then
      raise exception 'Pembayaran QRIS ini sudah menjadi transaksi';
    end if;
    if v_gateway is distinct from 'midtrans'
       or p_payment_method_id is distinct from v_mp.payment_method_id
       or p_barber_id is distinct from v_mp.barber_id
       or p_items is distinct from v_mp.items
       or v_name is distinct from v_mp.customer_name then
      raise exception 'Data transaksi tidak sama dengan pembayaran QRIS' using errcode = '22023';
    end if;
    if v_proof is not null then
      raise exception 'Pembayaran QRIS Midtrans tidak memakai foto bukti';
    end if;
    -- The booking comes from the order row (set at charge time), never from the client.
    if p_booking_id is distinct from v_mp.booking_id then
      raise exception 'Booking tidak sama dengan pembayaran QRIS' using errcode = '22023';
    end if;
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

  -- 3) optional: link the booking (status -> selesai) in this same database transaction.
  --    A paid QRIS order is always saved: if its booking was rejected, cancelled or used meanwhile,
  --    the transaction is saved without the link instead of blocking money already received.
  if p_booking_id is not null then
    if p_midtrans_order_id is null or exists (
      select 1 from bookings
      where id = p_booking_id and transaction_id is null and status not in ('ditolak', 'batal')
    ) then
      perform public.link_booking_transaction(p_booking_id, v_id);
    end if;
  end if;

  -- 4) optional: link the paid Midtrans order (checks total = amount; same database transaction)
  if p_midtrans_order_id is not null then
    perform public.midtrans_link_transaction(p_midtrans_order_id, v_id);
  end if;

  return jsonb_build_object(
    'id', v_id,
    'total', (select total from barber_transactions where id = v_id)
  );
end;
$$;

