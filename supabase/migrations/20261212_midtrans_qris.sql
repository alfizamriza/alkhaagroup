-- =====================================================================
-- Midtrans QRIS (Core API) for the barber kasir
--   1. payment_methods.gateway + method "QRIS (Midtrans)" (requires_proof = false)
--   2. midtrans_payments: one row per QRIS charge. Written ONLY by the server with service_role;
--      kasir reads own rows, Super Admin reads all, admin kost and anon nothing.
--   3. midtrans_apply_status(): idempotent status changes (webhook + polling), service_role only.
--      settlement is final; any status may become settlement (money received); other final
--      statuses never change.
--   4. midtrans_link_transaction(): links a paid order to the transaction created in the same
--      database transaction (row lock, all conditions checked again, total = amount).
--   5. create_barber_transaction(): + p_midtrans_order_id. Null = behaviour unchanged.
--      The Midtrans method is rejected without a paid order of the caller.
-- Commission and price triggers are NOT changed. RLS of other tables is NOT changed.
-- Run once in the SQL Editor.
-- =====================================================================

-- ---------- 1. Payment method ----------
alter table public.payment_methods
  add column if not exists gateway text check (gateway is null or gateway = 'midtrans');
create unique index if not exists payment_methods_gateway_uq
  on public.payment_methods (gateway) where gateway is not null;
insert into public.payment_methods (name, requires_proof, gateway)
values ('QRIS (Midtrans)', false, 'midtrans')
on conflict (name) do update set requires_proof = false, gateway = 'midtrans';

-- ---------- 2. midtrans_payments ----------
create table if not exists public.midtrans_payments (
  id                      uuid primary key default gen_random_uuid(),
  order_id                text not null unique check (order_id ~ '^TRJ-[0-9]{14}-[A-Z0-9]{6}$'),
  midtrans_transaction_id text,
  status                  text not null default 'pending'
                          check (status in ('pending', 'settlement', 'expire', 'cancel', 'deny', 'failure')),
  fraud_status            text,
  amount                  numeric(12,2) not null check (amount > 0),
  items                   jsonb not null check (jsonb_typeof(items) = 'array'
                                                and jsonb_array_length(items) between 1 and 30),
  barber_id               uuid not null references public.barbers(id),
  payment_method_id       uuid not null references public.payment_methods(id),
  customer_name           text check (customer_name is null or char_length(customer_name) <= 80),
  qr_url                  text,
  expiry_time             timestamptz,
  raw_payload             jsonb,
  transaction_id          uuid unique references public.barber_transactions(id) on delete set null,
  finalized_at            timestamptz,  -- stays set when a correction later deletes the transaction
  created_by              uuid not null default auth.uid() references public.profiles(id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists midtrans_payments_owner_idx
  on public.midtrans_payments (created_by, status, created_at);

drop trigger if exists trg_midtrans_payments_updated on public.midtrans_payments;
create trigger trg_midtrans_payments_updated before update on public.midtrans_payments
  for each row execute function public.set_updated_at();
drop trigger if exists trg_log_midtrans_payments on public.midtrans_payments;
create trigger trg_log_midtrans_payments after insert or update or delete on public.midtrans_payments
  for each row execute function public.log_changes();

alter table public.midtrans_payments enable row level security;
revoke all on public.midtrans_payments from anon, authenticated;
grant select on public.midtrans_payments to authenticated;
drop policy if exists "midtrans_select_own" on public.midtrans_payments;
create policy "midtrans_select_own" on public.midtrans_payments
  for select to authenticated
  using (public.app_role() = 'kasir_barber' and created_by = auth.uid());
drop policy if exists "midtrans_select_sa" on public.midtrans_payments;
create policy "midtrans_select_sa" on public.midtrans_payments
  for select to authenticated
  using (public.app_role() = 'super_admin');
-- No insert/update/delete policy: only service_role (server) writes.

-- ---------- 3. Status changes (webhook + polling) ----------
create or replace function public.midtrans_apply_status(
  p_order_id       text,
  p_status         text,
  p_fraud_status   text,
  p_gross_amount   numeric,
  p_transaction_id text,
  p_raw            jsonb
)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v     midtrans_payments%rowtype;
  v_new text;
begin
  select * into v from midtrans_payments where order_id = p_order_id for update;
  if not found then
    raise exception 'Order tidak dikenal' using errcode = 'P0002';
  end if;
  if p_gross_amount is distinct from v.amount then
    raise exception 'Nominal tidak cocok' using errcode = '22023';
  end if;

  v_new := case
    when p_status in ('settlement', 'capture') and coalesce(p_fraud_status, 'accept') = 'accept' then 'settlement'
    when p_status in ('settlement', 'capture') and p_fraud_status = 'deny' then 'deny'
    when p_status in ('pending', 'expire', 'cancel', 'deny', 'failure') then p_status
    else null  -- challenge, refund, unknown: record the payload only
  end;

  if v_new is null or v.status = 'settlement' or (v.status <> 'pending' and v_new <> 'settlement') then
    update midtrans_payments set raw_payload = p_raw where id = v.id;
    return v.status;
  end if;

  update midtrans_payments
  set status = v_new,
      fraud_status = p_fraud_status,
      midtrans_transaction_id = coalesce(p_transaction_id, midtrans_transaction_id),
      raw_payload = p_raw
  where id = v.id;
  return v_new;
end;
$$;
revoke all on function public.midtrans_apply_status(text, text, text, numeric, text, jsonb) from public, anon, authenticated;
grant execute on function public.midtrans_apply_status(text, text, text, numeric, text, jsonb) to service_role;

-- ---------- 4. Link a paid order to its transaction ----------
create or replace function public.midtrans_link_transaction(p_order_id text, p_transaction_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v   midtrans_payments%rowtype;
  trx barber_transactions%rowtype;
begin
  select * into v from midtrans_payments where order_id = p_order_id for update;  -- serialises finalize
  if not found or v.created_by is distinct from auth.uid() then
    raise exception 'Pembayaran QRIS tidak ditemukan' using errcode = '42501';
  end if;
  if v.status <> 'settlement' then
    raise exception 'Pembayaran QRIS belum lunas';
  end if;
  if v.finalized_at is not null then
    raise exception 'Pembayaran QRIS ini sudah menjadi transaksi';
  end if;

  select * into trx from barber_transactions where id = p_transaction_id;
  if not found
     or trx.created_by is distinct from auth.uid()
     or trx.payment_method_id is distinct from v.payment_method_id
     or trx.barber_id is distinct from v.barber_id then
    raise exception 'Transaksi tidak sesuai dengan pembayaran QRIS' using errcode = '42501';
  end if;
  if trx.total is distinct from v.amount then
    raise exception 'Total transaksi (%) tidak sama dengan nominal QRIS (%). Hubungi Super Admin.', trx.total, v.amount;
  end if;

  update midtrans_payments
  set transaction_id = p_transaction_id, finalized_at = now()
  where id = v.id;
end;
$$;
revoke all on function public.midtrans_link_transaction(text, uuid) from public, anon;
grant execute on function public.midtrans_link_transaction(text, uuid) to authenticated;

-- ---------- 5. create_barber_transaction + p_midtrans_order_id ----------
drop function if exists public.create_barber_transaction(uuid, uuid, text, jsonb, text, uuid);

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

revoke execute on function public.create_barber_transaction(uuid, uuid, text, jsonb, text, uuid, text) from public, anon;
grant execute on function public.create_barber_transaction(uuid, uuid, text, jsonb, text, uuid, text) to authenticated;
