-- Tahap 4 Bagian B: rent invoices and payments
-- Only TIGHTENS access. No policy is loosened. refresh_invoice_status() and sync_room_status() are NOT changed.
-- Run once in the Supabase SQL Editor, then regenerate types.

begin;

-- ---------- 1. Setting: due date = period start + N days (Super Admin can change) ----------
insert into public.app_settings (key, value)
values ('rent_due_days', to_jsonb('5'::text))
on conflict (key) do nothing;

-- ---------- 2. Invoice status is always derived from payments (all roles) ----------
-- Any manual write of status (insert or update, by any role) is overwritten here.
-- refresh_invoice_status() still fires after payments; its UPDATE passes through this trigger
-- and gets the same result.
create or replace function public.derive_invoice_status()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_paid numeric;
begin
  select coalesce(sum(amount), 0) into v_paid from rent_payments where invoice_id = new.id;
  new.status := case
    when v_paid <= 0          then 'belum_bayar'::invoice_status
    when v_paid >= new.amount then 'lunas'::invoice_status
    else 'sebagian'::invoice_status
  end;
  return new;
end;
$$;

drop trigger if exists trg_derive_invoice_status on public.rent_invoices;
create trigger trg_derive_invoice_status
  before insert or update on public.rent_invoices
  for each row execute function public.derive_invoice_status();

-- ---------- 3. Admin Kost: no direct insert/update of invoices ----------
-- Invoices are created only by generate_rent_invoices() (amount from the room price).
-- Corrections are a Super Admin task (super_admin keeps its full-access policy).
drop policy if exists "invoices_kost_insert" on public.rent_invoices;
drop policy if exists "invoices_kost_update" on public.rent_invoices;

-- ---------- 4. RPC: create due invoices for all active tenants ----------
-- Periods are anchored to the tenant's start_date (start + n months/years), so month ends never drift.
-- Creates every period that starts on or before today + 7 days and not after the tenant's end_date.
-- Periods that ended before the tenant was entered into the system are skipped (no invented arrears).
-- Safe to run repeatedly: unique (tenant_id, period_start) + on conflict do nothing.
create or replace function public.generate_rent_invoices()
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  v_due_days int  := coalesce((select (value #>> '{}')::int from app_settings where key = 'rent_due_days'), 5);
  v_horizon  date := public.today_wib() + 7;
  v_count    int  := 0;
  v_rows     int;
  v_step     interval;
  v_n        int;
  v_start    date;
  v_next     date;
  t          record;
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'admin_kost') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;

  for t in
    select tn.id, tn.room_id, tn.start_date, tn.end_date,
           (tn.created_at at time zone 'Asia/Jakarta')::date as entered_on,
           r.price, r.price_period
    from tenants tn
    join rooms r on r.id = tn.room_id
    where tn.status = 'aktif'
    for update of tn
  loop
    v_step := case when t.price_period = 'tahunan' then interval '1 year' else interval '1 month' end;
    v_n := 0;
    loop
      v_start := (t.start_date + v_step * v_n)::date;
      exit when v_start > v_horizon or (t.end_date is not null and v_start > t.end_date);
      v_next := (t.start_date + v_step * (v_n + 1))::date;

      if v_next - 1 >= t.entered_on then
        insert into rent_invoices (tenant_id, room_id, period_start, period_end, amount, due_date, created_by)
        values (t.id, t.room_id, v_start, v_next - 1, t.price, v_start + v_due_days, auth.uid())
        on conflict (tenant_id, period_start) do nothing;
        get diagnostics v_rows = row_count;
        v_count := v_count + v_rows;
      end if;

      v_n := v_n + 1;
      exit when v_n > 1200;  -- safety stop
    end loop;
  end loop;

  return v_count;
end;
$$;

revoke execute on function public.generate_rent_invoices() from public, anon;
grant execute on function public.generate_rent_invoices() to authenticated;

-- ---------- 5. Payments ----------
alter table public.rent_payments
  add constraint rent_payments_proof_path_chk
  check (proof_path is null or proof_path like 'kost/proofs/%');

-- Admin Kost: own proof folder, active method, proof required when the method requires it,
-- payment date within the last 7 days (not in the future).
drop policy if exists "payments_kost_insert" on public.rent_payments;
create policy "payments_kost_insert" on public.rent_payments
  for insert to authenticated
  with check (
    public.app_role() = 'admin_kost'
    and created_by = auth.uid()
    and paid_at <= public.today_wib()
    and paid_at >= public.today_wib() - 7
    and (proof_path is null or proof_path like ('kost/proofs/' || auth.uid()::text || '/%'))
    and exists (
      select 1 from public.payment_methods pm
      where pm.id = payment_method_id
        and pm.is_active
        and (proof_path is not null or not pm.requires_proof)
    )
  );

-- All roles: a payment may not exceed what is left on the invoice (no credit balance).
-- The invoice row is locked so two payments at once cannot both pass.
create or replace function public.guard_rent_payment()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_amount numeric;
  v_paid   numeric;
begin
  select amount into v_amount from rent_invoices where id = new.invoice_id for update;
  if not found then
    raise exception 'Tagihan tidak ditemukan';
  end if;
  select coalesce(sum(amount), 0) into v_paid
  from rent_payments where invoice_id = new.invoice_id and id <> new.id;
  if v_paid + new.amount > v_amount then
    raise exception 'Jumlah pembayaran melebihi sisa tagihan';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_rent_payment on public.rent_payments;
create trigger trg_guard_rent_payment
  before insert or update on public.rent_payments
  for each row execute function public.guard_rent_payment();

commit;
