-- Tahap 3 Bagian A: kasir transaction
-- Only TIGHTENS access. No policy is loosened. Commission trigger prepare_transaction_item() is NOT changed.
-- Run once in the Supabase SQL Editor, then regenerate types.

begin;

-- ---------- 1. Payment proof ----------
alter table public.payment_methods
  add column if not exists requires_proof boolean not null default false;

update public.payment_methods set requires_proof = true where name in ('QRIS', 'Transfer Bank');

alter table public.barber_transactions
  add column if not exists proof_path text;

alter table public.barber_transactions
  add constraint barber_transactions_proof_path_chk
  check (proof_path is null or proof_path like 'barber/proofs/%');

-- ---------- 2. Kasir insert policies: tightened ----------
-- Header: trx_at and created_at must be "now" (no backdating), proof path must be the kasir's own,
-- and a method that requires proof must carry one.
drop policy if exists "barber_trx_kasir_insert" on public.barber_transactions;
create policy "barber_trx_kasir_insert" on public.barber_transactions
  for insert to authenticated
  with check (
    public.app_role() = 'kasir_barber'
    and created_by = auth.uid()
    and trx_at = now()
    and created_at = now()
    and (proof_path is null or proof_path like ('barber/proofs/' || auth.uid()::text || '/%'))
    and (
      proof_path is not null
      or not exists (
        select 1 from public.payment_methods pm
        where pm.id = payment_method_id and pm.requires_proof
      )
    )
  );

-- Items: only into a transaction the kasir created in the SAME database transaction
-- (created_at = now()), so saved transactions can never get extra items.
drop policy if exists "trx_items_kasir_insert" on public.transaction_items;
create policy "trx_items_kasir_insert" on public.transaction_items
  for insert to authenticated
  with check (
    public.app_role() = 'kasir_barber'
    and exists (
      select 1 from public.barber_transactions t
      where t.id = transaction_id
        and t.created_by = auth.uid()
        and t.created_at = now()
    )
  );

-- ---------- 3. A transaction must contain at least one item (checked at commit) ----------
create or replace function public.ensure_transaction_has_items()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if exists (select 1 from barber_transactions where id = new.id)
     and not exists (select 1 from transaction_items where transaction_id = new.id) then
    raise exception 'Transaksi harus berisi minimal satu layanan';
  end if;
  return null;
end;
$$;

create constraint trigger trg_ensure_transaction_has_items
  after insert on public.barber_transactions
  deferrable initially deferred
  for each row execute function public.ensure_transaction_has_items();

-- ---------- 4. RPC: header then items, atomically (security invoker: RLS applies) ----------
create or replace function public.create_barber_transaction(
  p_barber_id         uuid,
  p_payment_method_id uuid,
  p_customer_name     text,
  p_items             jsonb,
  p_proof_path        text default null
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
  if coalesce(public.app_role(), '') not in ('super_admin', 'kasir_barber') then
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

  return jsonb_build_object(
    'id', v_id,
    'total', (select total from barber_transactions where id = v_id)
  );
end;
$$;

revoke execute on function public.create_barber_transaction(uuid, uuid, text, jsonb, text) from public, anon;
grant execute on function public.create_barber_transaction(uuid, uuid, text, jsonb, text) to authenticated;

commit;
