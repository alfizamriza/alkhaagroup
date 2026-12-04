-- Tahap 5: reports, activity log hardening
-- Report functions are SECURITY INVOKER (RLS of the caller still applies) and reject every role
-- except super_admin with errcode 42501. Dates are WIB. Max range 366 days.
-- Only TIGHTENS access. Commission triggers are NOT changed.
-- Run once in the Supabase SQL Editor, then regenerate types.

begin;

-- =====================================================================
-- 1. Activity log: read-only for Super Admin (was "for all")
-- =====================================================================
drop policy if exists "super_admin_all" on public.activity_logs;
create policy "activity_logs_admin_select" on public.activity_logs
  for select to authenticated
  using (public.app_role() = 'super_admin');

-- Rows are written only by log_changes() (security definer, table owner).
-- TRUNCATE is not covered by RLS, so remove the write privileges as well.
revoke insert, update, delete, truncate on public.activity_logs from anon, authenticated;

create index if not exists activity_logs_table_idx on public.activity_logs (table_name, created_at desc);
create index if not exists activity_logs_user_idx  on public.activity_logs (user_id, created_at desc);

-- =====================================================================
-- 2. Log settings and room facilities too
-- =====================================================================
-- record_id: id, or key (app_settings), or room_id:facility_id (room_facilities).
create or replace function public.log_changes()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_row jsonb;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  insert into activity_logs (user_id, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(),
    tg_op,
    tg_table_name,
    coalesce(
      v_row ->> 'id',
      v_row ->> 'key',
      case when v_row ? 'room_id' and v_row ? 'facility_id'
           then (v_row ->> 'room_id') || ':' || (v_row ->> 'facility_id') end
    ),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['app_settings', 'facilities', 'room_facilities']
  loop
    execute format('drop trigger if exists trg_log_%1$s on public.%1$I', t);
    execute format(
      'create trigger trg_log_%1$s after insert or update or delete on public.%1$I
       for each row execute function public.log_changes()', t);
  end loop;
end;
$$;

-- =====================================================================
-- 3. Report functions (Super Admin only)
-- =====================================================================

-- Shared guard: role, valid range, max 366 days.
create or replace function public.report_guard(p_from date, p_to date)
returns void
language plpgsql stable security invoker
set search_path = public
as $$
begin
  if public.app_role() is distinct from 'super_admin' then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Rentang tanggal tidak valid' using errcode = '22023';
  end if;
  if p_to - p_from > 365 then
    raise exception 'Rentang maksimal 366 hari' using errcode = '22023';
  end if;
end;
$$;

-- Income, expense, profit per business.
create or replace function public.report_totals(p_from date, p_to date)
returns table (business public.business_type, pemasukan numeric, pengeluaran numeric, laba numeric)
language plpgsql stable security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Jakarta';
  v_end   timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Jakarta';
begin
  perform public.report_guard(p_from, p_to);
  return query
  with inc as (
    select 'barber'::public.business_type as b, coalesce(sum(t.total), 0)::numeric as amt
    from barber_transactions t
    where t.trx_at >= v_start and t.trx_at < v_end
    union all
    select 'kost'::public.business_type, coalesce(sum(p.amount), 0)::numeric
    from rent_payments p
    where p.paid_at between p_from and p_to
  ),
  sp as (
    select e.business as b, sum(e.amount)::numeric as amt
    from expenses e
    where e.expense_date between p_from and p_to
    group by e.business
  )
  select i.b, i.amt, coalesce(s.amt, 0), i.amt - coalesce(s.amt, 0)
  from inc i left join sp s on s.b = i.b
  order by i.b;
end;
$$;

-- Trend per day or per month, every period present (zeros included).
create or replace function public.report_trend(p_from date, p_to date, p_grain text)
returns table (period date, business public.business_type, pemasukan numeric, pengeluaran numeric)
language plpgsql stable security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Jakarta';
  v_end   timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Jakarta';
begin
  perform public.report_guard(p_from, p_to);
  if p_grain is null or p_grain not in ('day', 'month') then
    raise exception 'Satuan periode tidak valid' using errcode = '22023';
  end if;
  return query
  with periods as (
    select g::date as d
    from generate_series(
      date_trunc(p_grain, p_from::timestamp),
      p_to::timestamp,
      case when p_grain = 'month' then interval '1 month' else interval '1 day' end
    ) g
  ),
  biz as (select unnest(array['barber', 'kost']::public.business_type[]) as b),
  inc as (
    select 'barber'::public.business_type as b,
           date_trunc(p_grain, t.trx_at at time zone 'Asia/Jakarta')::date as d,
           sum(t.total)::numeric as amt
    from barber_transactions t
    where t.trx_at >= v_start and t.trx_at < v_end
    group by 2
    union all
    select 'kost'::public.business_type,
           date_trunc(p_grain, p.paid_at::timestamp)::date,
           sum(p.amount)::numeric
    from rent_payments p
    where p.paid_at between p_from and p_to
    group by 2
  ),
  sp as (
    select e.business as b, date_trunc(p_grain, e.expense_date::timestamp)::date as d, sum(e.amount)::numeric as amt
    from expenses e
    where e.expense_date between p_from and p_to
    group by 1, 2
  )
  select pr.d, bz.b, coalesce(i.amt, 0), coalesce(s.amt, 0)
  from periods pr
  cross join biz bz
  left join inc i on i.d = pr.d and i.b = bz.b
  left join sp  s on s.d = pr.d and s.b = bz.b
  order by pr.d, bz.b;
end;
$$;

-- Per barber: transactions, revenue, commission (stored per item at transaction time),
-- fixed salary prorated by calendar days, total.
-- gaji_tetap = commission_value x faktor_gaji, where
-- faktor_gaji = sum over each month touched of (days of the range in that month / days in that month).
-- The fixed salary uses the CURRENT commission_value (no history yet).
-- Listed: active barbers, plus inactive ones with transactions in the range.
create or replace function public.report_barbers(p_from date, p_to date)
returns table (
  barber_id uuid, barber_name text, is_active boolean,
  commission_type public.commission_type, commission_value numeric,
  jumlah_transaksi bigint, pendapatan numeric, komisi numeric,
  faktor_gaji numeric, gaji_tetap numeric, total numeric
)
language plpgsql stable security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_start  timestamptz := p_from::timestamp at time zone 'Asia/Jakarta';
  v_end    timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Jakarta';
  v_factor numeric;
begin
  perform public.report_guard(p_from, p_to);

  select coalesce(sum(
           (least(p_to, m.me - 1) - greatest(p_from, m.ms) + 1)::numeric / (m.me - m.ms)
         ), 0)
  into v_factor
  from (
    select g::date as ms, (g + interval '1 month')::date as me
    from generate_series(date_trunc('month', p_from::timestamp), p_to::timestamp, interval '1 month') g
  ) m;

  return query
  with trx as (
    select t.barber_id as bid,
           count(distinct t.id) as n,
           sum(i.price * i.qty)::numeric as rev,
           sum(i.commission_amount)::numeric as kom
    from barber_transactions t
    join transaction_items i on i.transaction_id = t.id
    where t.trx_at >= v_start and t.trx_at < v_end
    group by t.barber_id
  ),
  agg as (
    select b.id, b.name, b.is_active, b.commission_type, b.commission_value::numeric as cv,
           coalesce(x.n, 0)::bigint as n, coalesce(x.rev, 0) as rev, coalesce(x.kom, 0) as kom,
           case when b.commission_type = 'gaji_tetap'
                then round(b.commission_value * v_factor, 2) else 0 end::numeric as gaji
    from barbers b
    left join trx x on x.bid = b.id
    where b.is_active or x.bid is not null
  )
  select r.id, r.name, r.is_active, r.commission_type, r.cv, r.n, r.rev, r.kom,
         round(v_factor, 6), r.gaji, r.kom + r.gaji
  from agg r
  order by r.name;
end;
$$;

-- Per service (name snapshot from the item).
create or replace function public.report_services(p_from date, p_to date)
returns table (service_name text, category_name text, qty bigint, pendapatan numeric)
language plpgsql stable security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Jakarta';
  v_end   timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Jakarta';
begin
  perform public.report_guard(p_from, p_to);
  return query
  select coalesce(i.service_name, s.name), c.name, sum(i.qty)::bigint, sum(i.price * i.qty)::numeric
  from barber_transactions t
  join transaction_items i on i.transaction_id = t.id
  join services s on s.id = i.service_id
  join service_categories c on c.id = s.category_id
  where t.trx_at >= v_start and t.trx_at < v_end
  group by i.service_id, coalesce(i.service_name, s.name), c.name
  order by 4 desc, 1;
end;
$$;

-- Per business and payment method.
create or replace function public.report_payment_methods(p_from date, p_to date)
returns table (business public.business_type, method_name text, jumlah bigint, nominal numeric)
language plpgsql stable security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Jakarta';
  v_end   timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Jakarta';
begin
  perform public.report_guard(p_from, p_to);
  return query
  select 'barber'::public.business_type, coalesce(m.name, 'Tanpa metode'), count(*)::bigint, sum(t.total)::numeric
  from barber_transactions t
  left join payment_methods m on m.id = t.payment_method_id
  where t.trx_at >= v_start and t.trx_at < v_end
  group by 2
  union all
  select 'kost'::public.business_type, coalesce(m.name, 'Tanpa metode'), count(*)::bigint, sum(p.amount)::numeric
  from rent_payments p
  left join payment_methods m on m.id = p.payment_method_id
  where p.paid_at between p_from and p_to
  group by 2
  order by 1, 4 desc;
end;
$$;

-- Rent payments per room (active rooms always listed; inactive ones only if paid in range).
create or replace function public.report_kost_rooms(p_from date, p_to date)
returns table (room_id uuid, room_number text, jumlah bigint, nominal numeric)
language plpgsql stable security invoker
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public.report_guard(p_from, p_to);
  return query
  with paid as (
    select i.room_id as rid, count(*)::bigint as n, sum(p.amount)::numeric as amt
    from rent_payments p
    join rent_invoices i on i.id = p.invoice_id
    where p.paid_at between p_from and p_to
    group by i.room_id
  )
  select r.id, r.room_number, coalesce(x.n, 0)::bigint, coalesce(x.amt, 0)::numeric
  from rooms r
  left join paid x on x.rid = r.id
  where r.is_active or x.rid is not null
  order by r.floor, r.sort_order, r.room_number;
end;
$$;

-- Expenses per business and category.
create or replace function public.report_expense_categories(p_from date, p_to date)
returns table (business public.business_type, category_name text, jumlah bigint, nominal numeric)
language plpgsql stable security invoker
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public.report_guard(p_from, p_to);
  return query
  select e.business, coalesce(c.name, 'Tanpa kategori'), count(*)::bigint, sum(e.amount)::numeric
  from expenses e
  left join expense_categories c on c.id = e.category_id
  where e.expense_date between p_from and p_to
  group by 1, 2
  order by 1, 4 desc;
end;
$$;

-- Occupancy: occupied room-days / available room-days, active rooms only.
-- The range end is capped at today (future days are not counted).
-- A room-day is occupied when a tenant lived there that day (active, or ended on/after that day).
create or replace function public.report_occupancy(p_from date, p_to date)
returns table (kamar int, hari int, hari_kamar_tersedia bigint, hari_kamar_terisi bigint, tingkat numeric)
language plpgsql stable security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_to    date := least(p_to, public.today_wib());
  v_rooms int;
  v_days  int;
  v_occ   bigint;
begin
  perform public.report_guard(p_from, p_to);
  select count(*)::int into v_rooms from rooms where is_active;
  v_days := greatest(v_to - p_from + 1, 0);

  select count(*) into v_occ
  from rooms r
  cross join generate_series(p_from::timestamp, v_to::timestamp, interval '1 day') d
  where r.is_active
    and exists (
      select 1 from tenants t
      where t.room_id = r.id
        and t.start_date <= d::date
        and (t.status = 'aktif' or t.end_date >= d::date)
    );

  return query
  select v_rooms, v_days, (v_rooms * v_days)::bigint, coalesce(v_occ, 0),
         case when v_rooms * v_days = 0 then 0::numeric
              else round(coalesce(v_occ, 0) * 100.0 / (v_rooms * v_days), 1) end;
end;
$$;

-- Execute: logged-in users only (the guard rejects every role except super_admin).
do $$
declare f text;
begin
  foreach f in array array[
    'report_guard(date, date)',
    'report_totals(date, date)',
    'report_trend(date, date, text)',
    'report_barbers(date, date)',
    'report_services(date, date)',
    'report_payment_methods(date, date)',
    'report_kost_rooms(date, date)',
    'report_expense_categories(date, date)',
    'report_occupancy(date, date)'
  ]
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

commit;
