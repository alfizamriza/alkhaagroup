-- 2026-12-10: Super Admin corrections (Pekerjaan 2).
--
-- * corrections: one row per correction, with a required reason and before/after snapshots.
-- * guard_correction: direct DELETE/UPDATE of bookkeeping rows is rejected; changes go through
--   the correct_* functions below (which set a transaction-local flag and record the reason).
-- * rent_invoices.cancelled_at: "Batalkan" keeps the row (so it is not generated again) but
--   hides it from lists, dashboards, reports and the overdue marker, and blocks payments.
--
-- The commission/price trigger (prepare_transaction_item) is NOT changed: correcting an item
-- recomputes price (catalog, unless flexible) and commission (current rule) as on insert.
--
-- Exemptions in guard_correction, in this order:
--   1. current_user = 'service_role': requests made with SUPABASE_SECRET_KEY. Used only by the
--      test-data cleanup (scripts/e2e/cleanup.mjs). App users, Super Admin included, always run
--      as "authenticated", so this never applies to them.
--   2. pg_trigger_depth() > 1: rows changed by another trigger or by a foreign-key cascade
--      (items deleted with their transaction, invoice status refresh).
--   3. app.correction = 'on': set (transaction-local) only inside the correct_* functions.
-- The SQL Editor (role postgres) is NOT exempt. For a deliberate manual fix there, run inside
-- one transaction:  begin; set local app.correction = 'on'; ...; commit;

-- =====================================================================
-- 1. Table corrections
-- =====================================================================
create table public.corrections (
  id                uuid primary key default gen_random_uuid(),
  table_name        text not null check (table_name in ('barber_transactions', 'transaction_items', 'rent_payments', 'rent_invoices', 'expenses')),
  record_id         uuid not null,
  action            text not null check (action in ('ubah', 'hapus', 'batal')),
  business          public.business_type not null,
  data_date         date not null,          -- business date of the record (trx date WIB, paid_at, period_start, expense_date)
  new_data_date     date,                   -- expense moved to another date
  barber_id         uuid,                   -- barber of the transaction (for the pay slip note); no FK on purpose
  amount_delta      numeric(12,2),          -- change of income/expense; null when none (invoice cancel/delete)
  commission_delta  numeric(12,2),          -- change of barber commission
  reason            text not null check (char_length(btrim(reason)) between 5 and 500),
  before            jsonb not null,
  after             jsonb,
  created_by        uuid not null default auth.uid() references public.profiles(id),
  created_at        timestamptz not null default now()
);
create index corrections_data_date_idx on public.corrections (data_date);
create index corrections_new_data_date_idx on public.corrections (new_data_date) where new_data_date is not null;
create index corrections_record_idx on public.corrections (table_name, record_id);

alter table public.corrections enable row level security;
create policy "corrections_admin_select" on public.corrections
  for select to authenticated
  using (public.app_role() = 'super_admin');
-- Insert only by Super Admin, and only inside a correct_* function (guard_correction below).
create policy "corrections_admin_insert" on public.corrections
  for insert to authenticated
  with check (public.app_role() = 'super_admin' and created_by = auth.uid());
-- Nobody in the app may change or remove a correction.
revoke update, delete, truncate on public.corrections from anon, authenticated;

create trigger trg_log_corrections after insert or update or delete on public.corrections
  for each row execute function public.log_changes();

-- =====================================================================
-- 2. Invoice cancellation
-- =====================================================================
alter table public.rent_invoices
  add column cancelled_at  timestamptz,
  add column cancel_reason text,
  add column cancelled_by  uuid references public.profiles(id),
  add constraint rent_invoices_cancel_chk check ((cancelled_at is null) = (cancel_reason is null));

-- Cancelled invoices are not listed and never count as unpaid or overdue.
create or replace view public.v_rent_invoices
with (security_invoker = true) as
  select
    i.id, i.tenant_id, t.full_name as tenant_name, i.room_id, r.room_number,
    i.period_start, i.period_end, i.amount, i.due_date, i.status,
    coalesce(p.paid, 0)               as paid_amount,
    i.amount - coalesce(p.paid, 0)    as remaining_amount,
    (i.status <> 'lunas' and i.due_date < public.today_wib()) as is_overdue
  from public.rent_invoices i
  join public.tenants t on t.id = i.tenant_id
  join public.rooms   r on r.id = i.room_id
  left join (
    select invoice_id, sum(amount) as paid from public.rent_payments group by invoice_id
  ) p on p.invoice_id = i.id
  where i.cancelled_at is null;

create or replace view public.v_room_map
with (security_invoker = true) as
  select
    r.id, r.room_number, r.floor, r.sort_order, r.status,
    r.price, r.price_period, rt.name as room_type,
    t.id as tenant_id, t.full_name as tenant_name, t.end_date,
    coalesce(o.overdue, false) as has_overdue
  from public.rooms r
  left join public.room_types rt on rt.id = r.room_type_id
  left join public.tenants t on t.room_id = r.id and t.status = 'aktif'
  left join lateral (
    select true as overdue
    from public.rent_invoices i
    where i.tenant_id = t.id and i.cancelled_at is null
      and i.status <> 'lunas' and i.due_date < public.today_wib()
    limit 1
  ) o on true
  where r.is_active;

-- A cancelled invoice cannot be paid (same function as before, plus the cancelled check).
create or replace function public.guard_rent_payment()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_amount    numeric;
  v_paid      numeric;
  v_cancelled timestamptz;
begin
  select amount, cancelled_at into v_amount, v_cancelled from rent_invoices where id = new.invoice_id for update;
  if not found then
    raise exception 'Tagihan tidak ditemukan';
  end if;
  if v_cancelled is not null then
    raise exception 'Tagihan sudah dibatalkan';
  end if;
  select coalesce(sum(amount), 0) into v_paid
  from rent_payments where invoice_id = new.invoice_id and id <> new.id;
  if v_paid + new.amount > v_amount then
    raise exception 'Jumlah pembayaran melebihi sisa tagihan';
  end if;
  return new;
end;
$$;

-- =====================================================================
-- 3. guard_correction
-- =====================================================================
-- security invoker on purpose: current_user must be the caller's role (service_role / authenticated).
create or replace function public.guard_correction()
returns trigger
language plpgsql security invoker
set search_path = public
as $$
begin
  if current_user = 'service_role' then          -- test-data cleanup with the secret key only
    return coalesce(new, old);
  end if;
  if pg_trigger_depth() > 1 then                 -- cascades and other triggers
    return coalesce(new, old);
  end if;
  if current_setting('app.correction', true) = 'on' then  -- inside a correct_* function
    return coalesce(new, old);
  end if;
  raise exception 'Perubahan ini hanya bisa lewat menu Koreksi Super Admin, dengan alasan.'
    using errcode = '42501';
end;
$$;

create trigger trg_guard_correction_del before delete on public.barber_transactions
  for each row execute function public.guard_correction();
create trigger trg_guard_correction_upd before update on public.transaction_items
  for each row execute function public.guard_correction();
create trigger trg_guard_correction_del before delete on public.transaction_items
  for each row execute function public.guard_correction();
create trigger trg_guard_correction_del before delete on public.rent_payments
  for each row execute function public.guard_correction();
create trigger trg_guard_correction_del before delete on public.rent_invoices
  for each row execute function public.guard_correction();
create trigger trg_guard_correction_cancel before update on public.rent_invoices
  for each row
  when (old.cancelled_at is distinct from new.cancelled_at
        or old.cancel_reason is distinct from new.cancel_reason
        or old.cancelled_by is distinct from new.cancelled_by)
  execute function public.guard_correction();
create trigger trg_guard_correction_upd before update on public.expenses
  for each row execute function public.guard_correction();
create trigger trg_guard_correction_del before delete on public.expenses
  for each row execute function public.guard_correction();
create trigger trg_guard_correction_ins before insert on public.corrections
  for each row execute function public.guard_correction();

-- =====================================================================
-- 4. Correction functions (security invoker: RLS applies; Super Admin only)
-- =====================================================================

-- Checks role and reason, then opens the correction window for this transaction.
create or replace function public.correction_begin(p_reason text)
returns text
language plpgsql security invoker
set search_path = public
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if public.app_role() is distinct from 'super_admin' then
    raise exception 'Hanya Super Admin yang bisa melakukan koreksi' using errcode = '42501';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 500 then
    raise exception 'Alasan koreksi wajib diisi, 5 sampai 500 karakter' using errcode = '22023';
  end if;
  perform set_config('app.correction', 'on', true);
  return v_reason;
end;
$$;

-- ---------- 4.1 Barber transaction: delete ----------
create or replace function public.correct_delete_transaction(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $$
declare
  v_reason  text := public.correction_begin(p_reason);
  v_trx     barber_transactions%rowtype;
  v_items   jsonb;
  v_comm    numeric;
  v_booking uuid;
  v_corr    uuid;
begin
  select * into v_trx from barber_transactions where id = p_id for update;
  if not found then
    raise exception 'Transaksi tidak ditemukan' using errcode = 'P0002';
  end if;
  select coalesce(jsonb_agg(to_jsonb(ti) order by ti.service_name), '[]'::jsonb), coalesce(sum(ti.commission_amount), 0)
    into v_items, v_comm
  from transaction_items ti where ti.transaction_id = p_id;

  -- Booking made into this transaction goes back to "dikonfirmasi" so it can be used again.
  update bookings set status = 'dikonfirmasi', transaction_id = null
  where transaction_id = p_id
  returning id into v_booking;

  insert into corrections (table_name, record_id, action, business, data_date, barber_id,
                           amount_delta, commission_delta, reason, before, after)
  values ('barber_transactions', p_id, 'hapus', 'barber', (v_trx.trx_at at time zone 'Asia/Jakarta')::date, v_trx.barber_id,
          -v_trx.total, -v_comm, v_reason,
          to_jsonb(v_trx) || jsonb_build_object('items', v_items, 'booking_id_reset', v_booking),
          null)
  returning id into v_corr;

  delete from barber_transactions where id = p_id;   -- items cascade; proof file is kept (path in before)
  perform set_config('app.correction', 'off', true);
  return v_corr;
end;
$$;

-- ---------- 4.2 Barber transaction item: qty / price ----------
-- Price: forced to the current catalog price by prepare_transaction_item unless the service is
-- flexible (then p_price is used). Commission: recomputed with the current rule. Total: refreshed.
create or replace function public.correct_update_transaction_item(p_item_id uuid, p_qty int, p_price numeric, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $$
declare
  v_reason    text := public.correction_begin(p_reason);
  v_old       transaction_items%rowtype;
  v_new       transaction_items%rowtype;
  v_trx       barber_transactions%rowtype;
  v_old_total numeric;
  v_new_total numeric;
  v_flexible  boolean;
  v_corr      uuid;
begin
  if p_qty is null or p_qty < 1 or p_qty > 99 then
    raise exception 'Jumlah harus 1 sampai 99' using errcode = '22023';
  end if;
  select * into v_old from transaction_items where id = p_item_id for update;
  if not found then
    raise exception 'Item transaksi tidak ditemukan' using errcode = 'P0002';
  end if;
  select * into v_trx from barber_transactions where id = v_old.transaction_id for update;
  v_old_total := v_trx.total;
  select is_flexible_price into v_flexible from services where id = v_old.service_id;
  if v_flexible and (p_price is null or p_price < 0 or p_price > 100000000) then
    raise exception 'Harga tidak valid' using errcode = '22023';
  end if;

  update transaction_items
  set qty = p_qty, price = case when v_flexible then p_price else price end
  where id = p_item_id
  returning * into v_new;
  select total into v_new_total from barber_transactions where id = v_old.transaction_id;

  if v_new.qty = v_old.qty and v_new.price = v_old.price and v_new.commission_amount = v_old.commission_amount then
    raise exception 'Tidak ada yang berubah' using errcode = '22023';
  end if;

  insert into corrections (table_name, record_id, action, business, data_date, barber_id,
                           amount_delta, commission_delta, reason, before, after)
  values ('transaction_items', p_item_id, 'ubah', 'barber', (v_trx.trx_at at time zone 'Asia/Jakarta')::date, v_trx.barber_id,
          v_new_total - v_old_total, v_new.commission_amount - v_old.commission_amount, v_reason,
          to_jsonb(v_old) || jsonb_build_object('transaction_total', v_old_total),
          to_jsonb(v_new) || jsonb_build_object('transaction_total', v_new_total))
  returning id into v_corr;

  perform set_config('app.correction', 'off', true);
  return v_corr;
end;
$$;

-- ---------- 4.3 Rent payment: delete (invoice status follows the existing trigger) ----------
create or replace function public.correct_delete_rent_payment(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $$
declare
  v_reason text := public.correction_begin(p_reason);
  v_pay    rent_payments%rowtype;
  v_before invoice_status;
  v_after  invoice_status;
  v_corr   uuid;
begin
  select * into v_pay from rent_payments where id = p_id for update;
  if not found then
    raise exception 'Pembayaran tidak ditemukan' using errcode = 'P0002';
  end if;
  select status into v_before from rent_invoices where id = v_pay.invoice_id for update;

  delete from rent_payments where id = p_id;          -- proof file is kept (path in before)
  select status into v_after from rent_invoices where id = v_pay.invoice_id;

  insert into corrections (table_name, record_id, action, business, data_date,
                           amount_delta, reason, before, after)
  values ('rent_payments', p_id, 'hapus', 'kost', v_pay.paid_at,
          -v_pay.amount, v_reason,
          to_jsonb(v_pay) || jsonb_build_object('invoice_status', v_before),
          jsonb_build_object('invoice_status', v_after))
  returning id into v_corr;

  perform set_config('app.correction', 'off', true);
  return v_corr;
end;
$$;

-- ---------- 4.4 Rent invoice: cancel / delete (only without payments) ----------
create or replace function public.correct_cancel_rent_invoice(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $$
declare
  v_reason text := public.correction_begin(p_reason);
  v_inv    rent_invoices%rowtype;
  v_new    rent_invoices%rowtype;
  v_corr   uuid;
begin
  select * into v_inv from rent_invoices where id = p_id for update;
  if not found then
    raise exception 'Tagihan tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_inv.cancelled_at is not null then
    raise exception 'Tagihan sudah dibatalkan' using errcode = '22023';
  end if;
  if exists (select 1 from rent_payments where invoice_id = p_id) then
    raise exception 'Tagihan yang sudah ada pembayarannya tidak bisa dibatalkan. Hapus pembayarannya dulu.' using errcode = '22023';
  end if;

  update rent_invoices
  set cancelled_at = now(), cancel_reason = v_reason, cancelled_by = auth.uid()
  where id = p_id
  returning * into v_new;

  insert into corrections (table_name, record_id, action, business, data_date, reason, before, after)
  values ('rent_invoices', p_id, 'batal', 'kost', v_inv.period_start, v_reason, to_jsonb(v_inv), to_jsonb(v_new))
  returning id into v_corr;

  perform set_config('app.correction', 'off', true);
  return v_corr;
end;
$$;

create or replace function public.correct_delete_rent_invoice(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $$
declare
  v_reason text := public.correction_begin(p_reason);
  v_inv    rent_invoices%rowtype;
  v_corr   uuid;
begin
  select * into v_inv from rent_invoices where id = p_id for update;
  if not found then
    raise exception 'Tagihan tidak ditemukan' using errcode = 'P0002';
  end if;
  if exists (select 1 from rent_payments where invoice_id = p_id) then
    raise exception 'Tagihan yang sudah ada pembayarannya tidak bisa dihapus. Hapus pembayarannya dulu.' using errcode = '22023';
  end if;

  insert into corrections (table_name, record_id, action, business, data_date, reason, before, after)
  values ('rent_invoices', p_id, 'hapus', 'kost', v_inv.period_start, v_reason, to_jsonb(v_inv), null)
  returning id into v_corr;

  delete from rent_invoices where id = p_id;
  perform set_config('app.correction', 'off', true);
  return v_corr;
end;
$$;

-- ---------- 4.5 Expense: update / delete ----------
create or replace function public.correct_update_expense(
  p_id uuid, p_category_id uuid, p_amount numeric, p_expense_date date, p_description text, p_reason text
)
returns uuid
language plpgsql security invoker
set search_path = public
as $$
declare
  v_reason text := public.correction_begin(p_reason);
  v_old    expenses%rowtype;
  v_new    expenses%rowtype;
  v_cat    expense_categories%rowtype;
  v_desc   text := nullif(btrim(coalesce(p_description, '')), '');
  v_corr   uuid;
begin
  select * into v_old from expenses where id = p_id for update;
  if not found then
    raise exception 'Pengeluaran tidak ditemukan' using errcode = 'P0002';
  end if;
  select * into v_cat from expense_categories where id = p_category_id;
  if not found or v_cat.business <> v_old.business then
    raise exception 'Kategori harus milik usaha yang sama' using errcode = '22023';
  end if;
  if not v_cat.is_active and p_category_id is distinct from v_old.category_id then
    raise exception 'Kategori sudah nonaktif' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then
    raise exception 'Jumlah tidak valid' using errcode = '22023';
  end if;
  if p_expense_date is null or p_expense_date > public.today_wib() then
    raise exception 'Tanggal tidak boleh di masa depan' using errcode = '22023';
  end if;
  if char_length(coalesce(v_desc, '')) > 500 then
    raise exception 'Keterangan maksimal 500 karakter' using errcode = '22023';
  end if;

  update expenses
  set category_id = p_category_id, amount = p_amount, expense_date = p_expense_date, description = v_desc
  where id = p_id
  returning * into v_new;

  if to_jsonb(v_new) = to_jsonb(v_old) then
    raise exception 'Tidak ada yang berubah' using errcode = '22023';
  end if;

  insert into corrections (table_name, record_id, action, business, data_date, new_data_date,
                           amount_delta, reason, before, after)
  values ('expenses', p_id, 'ubah', v_old.business, v_old.expense_date,
          nullif(v_new.expense_date, v_old.expense_date),
          v_new.amount - v_old.amount, v_reason, to_jsonb(v_old), to_jsonb(v_new))
  returning id into v_corr;

  perform set_config('app.correction', 'off', true);
  return v_corr;
end;
$$;

create or replace function public.correct_delete_expense(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $$
declare
  v_reason text := public.correction_begin(p_reason);
  v_old    expenses%rowtype;
  v_corr   uuid;
begin
  select * into v_old from expenses where id = p_id for update;
  if not found then
    raise exception 'Pengeluaran tidak ditemukan' using errcode = 'P0002';
  end if;

  insert into corrections (table_name, record_id, action, business, data_date, amount_delta, reason, before, after)
  values ('expenses', p_id, 'hapus', v_old.business, v_old.expense_date, -v_old.amount, v_reason, to_jsonb(v_old), null)
  returning id into v_corr;

  delete from expenses where id = p_id;              -- receipt file is kept (path in before)
  perform set_config('app.correction', 'off', true);
  return v_corr;
end;
$$;

-- ---------- 4.6 Execute rights ----------
do $$
declare f text;
begin
  foreach f in array array[
    'correction_begin(text)',
    'correct_delete_transaction(uuid, text)',
    'correct_update_transaction_item(uuid, int, numeric, text)',
    'correct_delete_rent_payment(uuid, text)',
    'correct_cancel_rent_invoice(uuid, text)',
    'correct_delete_rent_invoice(uuid, text)',
    'correct_update_expense(uuid, uuid, numeric, date, text, text)',
    'correct_delete_expense(uuid, text)'
  ]
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
