-- Migration 20261214: CRM pelanggan barbershop + pengingat win-back (WhatsApp klik-untuk-chat).
-- Run once in the Supabase SQL editor. Synced into supabase/schema.sql.
--
-- Access: kasir_barber and super_admin only (admin_kost has no policy here). Kasir may only read today's
-- barber_transactions (unchanged), so customer stats and visit history for kasir come from the security definer
-- functions customer_list(), customer_visits() and customer_segment_counts(): role-checked, aggregate per
-- customer, no commission columns. v_customer_stats itself stays security_invoker (RLS applies).
-- Phone numbers are stored normalized (62xxxxxxxxxx) and masked in activity_logs.

begin;

-- =====================================================================
-- 1. Helpers
-- =====================================================================

-- 08xx / +62 8xx / 62 8xx / 8xx, any spaces or dashes -> 628xxxxxxxx. Rejects anything else.
create or replace function public.normalize_phone(p text)
returns text
language plpgsql immutable
set search_path = public
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if d like '0%' then
    d := '62' || substr(d, 2);
  elsif d like '8%' then
    d := '62' || d;
  end if;
  if d !~ '^628[0-9]{7,11}$' then
    raise exception 'Nomor WhatsApp tidak valid' using errcode = '22023';
  end if;
  return d;
end;
$$;

-- 6281234567890 -> 62812*****890 (for logs)
create or replace function public.mask_phone(p text)
returns text
language sql immutable
as $$
  select case
    when p is null then null
    when char_length(p) <= 8 then repeat('*', char_length(p))
    else left(p, 5) || repeat('*', char_length(p) - 8) || right(p, 3)
  end
$$;

revoke execute on function public.normalize_phone(text) from public, anon;
grant execute on function public.normalize_phone(text) to authenticated;
revoke execute on function public.mask_phone(text) from public, anon;
grant execute on function public.mask_phone(text) to authenticated;


-- =====================================================================
-- 2. Tables
-- =====================================================================

create table public.customers (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(btrim(name)) between 1 and 80),
  phone              text not null unique,           -- normalized by trigger: 628xxxxxxxx
  notes              text check (notes is null or char_length(notes) <= 500),
  birth_date         date check (birth_date is null or birth_date >= date '1900-01-01'),
  marketing_consent  boolean not null default false,
  consent_at         timestamptz,                    -- set by trigger
  opt_out_at         timestamptz,                    -- set by trigger; forces marketing_consent = false
  created_by         uuid not null default auth.uid() references public.profiles(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index customers_name_idx on public.customers (lower(name));

create table public.message_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(btrim(name)) between 1 and 60),
  kind        text not null check (kind in ('winback', 'loyal', 'birthday')),
  body        text not null check (char_length(body) between 1 and 1000),  -- {nama} {hari} {layanan} {barber}
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.customer_reminders (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid not null references public.customers(id) on delete cascade,
  template_id   uuid references public.message_templates(id) on delete set null,
  channel       text not null default 'wa' check (channel = 'wa'),
  message_text  text not null check (char_length(message_text) between 1 and 1000),
  sent_by       uuid not null default auth.uid() references public.profiles(id),
  sent_at       timestamptz not null default now()
);
create index customer_reminders_customer_idx on public.customer_reminders (customer_id, sent_at desc);

-- Old transactions keep customer_id null; customer_name stays as before.
alter table public.barber_transactions
  add column if not exists customer_id uuid references public.customers(id) on delete set null;
create index if not exists barber_trx_customer_idx
  on public.barber_transactions (customer_id, trx_at) where customer_id is not null;

-- QRIS: the customer is fixed at charge time, like booking_id (finalize never takes it from the client).
alter table public.midtrans_payments
  add column if not exists customer_id uuid references public.customers(id) on delete set null;


-- =====================================================================
-- 3. Triggers
-- =====================================================================

-- Normalize phone, trim name, keep consent fields consistent. Client values for consent_at, created_by
-- and created_at are ignored.
create or replace function public.prepare_customer()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.name  := btrim(new.name);
  new.phone := public.normalize_phone(new.phone);
  if tg_op = 'INSERT' then
    new.consent_at := null;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.consent_at := old.consent_at;
  end if;

  if new.opt_out_at is not null then
    -- opt-out wins; its time is set by the database
    new.marketing_consent := false;
    new.opt_out_at := case when tg_op = 'UPDATE' and old.opt_out_at is not null then old.opt_out_at else now() end;
  elsif new.marketing_consent and (tg_op = 'INSERT' or not old.marketing_consent or old.opt_out_at is not null) then
    new.consent_at := now();  -- new consent, or consent again after an opt-out
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_customers_prepare before insert or update on public.customers
  for each row execute function public.prepare_customer();

create trigger trg_message_templates_updated before update on public.message_templates
  for each row execute function public.set_updated_at();

-- Reminder rules: consent required, no opt-out, at least 14 days after the previous reminder.
-- Locks the customer row so two clicks at the same time cannot both pass the 14-day check.
create or replace function public.guard_customer_reminder()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_c     public.customers%rowtype;
  v_last  timestamptz;
begin
  select * into v_c from customers where id = new.customer_id for update;
  if not found then
    raise exception 'Pelanggan tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_c.opt_out_at is not null or not v_c.marketing_consent then
    raise exception 'Pelanggan tidak bersedia menerima pesan promosi' using errcode = '22023';
  end if;
  select max(sent_at) into v_last from customer_reminders where customer_id = new.customer_id;
  if v_last is not null and v_last > now() - interval '14 days' then
    raise exception 'Pengingat terakhir dikirim % hari lalu. Jeda minimal 14 hari.',
      (public.today_wib() - (v_last at time zone 'Asia/Jakarta')::date)
      using errcode = '22023';
  end if;
  new.channel := 'wa';
  new.sent_at := now();
  new.sent_by := coalesce(auth.uid(), new.sent_by);
  return new;
end;
$$;

create trigger trg_customer_reminders_guard before insert on public.customer_reminders
  for each row execute function public.guard_customer_reminder();

-- activity_logs for customers with the phone number masked (log_changes() would store it in full).
create or replace function public.log_customer_changes()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old) || jsonb_build_object('phone', public.mask_phone(old.phone));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(new) || jsonb_build_object('phone', public.mask_phone(new.phone));
  end if;
  insert into activity_logs (user_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id'), v_old, v_new);
  return null;
end;
$$;

create trigger trg_log_customers after insert or update or delete on public.customers
  for each row execute function public.log_customer_changes();
create trigger trg_log_message_templates after insert or update or delete on public.message_templates
  for each row execute function public.log_changes();
-- customer_reminders is itself the record of what was sent; not copied to activity_logs.


-- =====================================================================
-- 4. RLS and grants
-- =====================================================================

alter table public.customers enable row level security;
alter table public.message_templates enable row level security;
alter table public.customer_reminders enable row level security;

create policy "super_admin_all" on public.customers for all to authenticated
  using (public.app_role() = 'super_admin') with check (public.app_role() = 'super_admin');
create policy "super_admin_all" on public.message_templates for all to authenticated
  using (public.app_role() = 'super_admin') with check (public.app_role() = 'super_admin');
create policy "super_admin_all" on public.customer_reminders for all to authenticated
  using (public.app_role() = 'super_admin') with check (public.app_role() = 'super_admin');

-- Kasir: read, add, edit customers (no delete).
create policy "customers_kasir_select" on public.customers
  for select to authenticated using (public.app_role() = 'kasir_barber');
create policy "customers_kasir_insert" on public.customers
  for insert to authenticated
  with check (public.app_role() = 'kasir_barber' and created_by = auth.uid());
create policy "customers_kasir_update" on public.customers
  for update to authenticated
  using (public.app_role() = 'kasir_barber') with check (public.app_role() = 'kasir_barber');

-- Kasir: read templates (writing them is Super Admin only).
create policy "message_templates_kasir_select" on public.message_templates
  for select to authenticated using (public.app_role() = 'kasir_barber');

-- Kasir: read and record reminders (no edit or delete).
create policy "customer_reminders_kasir_select" on public.customer_reminders
  for select to authenticated using (public.app_role() = 'kasir_barber');
create policy "customer_reminders_kasir_insert" on public.customer_reminders
  for insert to authenticated
  with check (public.app_role() = 'kasir_barber' and sent_by = auth.uid());

revoke all on public.customers, public.message_templates, public.customer_reminders from anon, authenticated;
grant select, delete on public.customers to authenticated;                    -- delete: RLS = Super Admin only
grant insert (name, phone, notes, birth_date, marketing_consent) on public.customers to authenticated;
grant update (name, phone, notes, birth_date, marketing_consent, opt_out_at) on public.customers to authenticated;
grant select, insert, update, delete on public.message_templates to authenticated;  -- write: RLS = Super Admin
grant select, delete on public.customer_reminders to authenticated;           -- delete: RLS = Super Admin
grant insert (customer_id, template_id, message_text) on public.customer_reminders to authenticated;


-- =====================================================================
-- 5. Stats view (security_invoker) and role-checked functions
-- =====================================================================

create view public.v_customer_stats
with (security_invoker = true) as
select
  c.id                                       as customer_id,
  max(t.trx_at)                              as last_visit_at,
  count(t.id)::int                           as visit_count,
  coalesce(sum(t.total), 0)::numeric(14,2)   as total_spent,
  fav.service_name                           as favorite_service,
  lb.name                                    as last_barber,
  case when max(t.trx_at) is null then null
       else public.today_wib() - (max(t.trx_at) at time zone 'Asia/Jakarta')::date
  end                                        as days_since_last_visit
from public.customers c
left join public.barber_transactions t on t.customer_id = c.id
left join lateral (
  select ti.service_name
  from public.transaction_items ti
  join public.barber_transactions t2 on t2.id = ti.transaction_id
  where t2.customer_id = c.id
  group by ti.service_name
  order by sum(ti.qty) desc, max(t2.trx_at) desc
  limit 1
) fav on true
left join lateral (
  select b.name
  from public.barber_transactions t3
  join public.barbers_pick b on b.id = t3.barber_id
  where t3.customer_id = c.id
  order by t3.trx_at desc
  limit 1
) lb on true
group by c.id, fav.service_name, lb.name;

grant select on public.v_customer_stats to authenticated;

-- Thresholds (Super Admin edits them in Pengaturan; all roles may read app_settings).
insert into public.app_settings (key, value) values
  ('crm_winback_days', '30'::jsonb),
  ('crm_loyal_visits', '5'::jsonb)
on conflict (key) do nothing;

create or replace function public.crm_setting(p_key text, p_default int)
returns int
language sql stable
set search_path = public
as $$
  select coalesce((select (value #>> '{}')::int from app_settings where key = p_key), p_default)
$$;

-- List / search / segment. Segments other than 'semua' only include customers who agreed to
-- marketing and did not opt out. p_days overrides the win-back threshold (30/45/60 chips).
create or replace function public.customer_list(
  p_search  text default null,
  p_segment text default 'semua',
  p_days    int  default null,
  p_limit   int  default 50,
  p_offset  int  default 0
)
returns table (
  id                     uuid,
  name                   text,
  phone                  text,
  birth_date             date,
  marketing_consent      boolean,
  opt_out_at             timestamptz,
  last_visit_at          timestamptz,
  visit_count            int,
  total_spent            numeric,
  favorite_service       text,
  last_barber            text,
  days_since_last_visit  int,
  last_reminder_at       timestamptz,
  total_count            bigint
)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_days   int := coalesce(p_days, public.crm_setting('crm_winback_days', 30));
  v_loyal  int := public.crm_setting('crm_loyal_visits', 5);
  v_q      text := nullif(btrim(coalesce(p_search, '')), '');
  v_digits text;
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;
  if p_segment not in ('semua', 'belum_balik', 'setia', 'sekali', 'ulang_tahun') then
    raise exception 'Segmen tidak dikenal' using errcode = '22023';
  end if;
  if v_days < 1 or v_days > 3650 then
    raise exception 'Ambang hari tidak valid' using errcode = '22023';
  end if;
  v_digits := nullif(regexp_replace(coalesce(v_q, ''), '\D', '', 'g'), '');
  if v_digits like '0%' then
    v_digits := '62' || substr(v_digits, 2);
  end if;

  return query
  with base as (
    select c.id, c.name, c.phone, c.birth_date, c.marketing_consent, c.opt_out_at,
           s.last_visit_at, s.visit_count, s.total_spent, s.favorite_service, s.last_barber,
           s.days_since_last_visit,
           (select max(r.sent_at) from customer_reminders r where r.customer_id = c.id) as last_reminder_at
    from customers c
    join v_customer_stats s on s.customer_id = c.id
    where (v_q is null
           or c.name ilike '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
           or (v_digits is not null and c.phone like '%' || v_digits || '%'))
      and (
        p_segment = 'semua'
        or (c.marketing_consent and c.opt_out_at is null and (
             (p_segment = 'belum_balik' and s.visit_count >= 1 and s.days_since_last_visit >= v_days)
          or (p_segment = 'setia'       and s.visit_count >= v_loyal)
          or (p_segment = 'sekali'      and s.visit_count = 1 and s.days_since_last_visit >= v_days)
          or (p_segment = 'ulang_tahun' and extract(month from c.birth_date)
                                            = extract(month from public.today_wib()))
        ))
      )
  )
  select b.*, count(*) over () as total_count
  from base b
  order by
    case when p_segment in ('belum_balik', 'sekali') then b.days_since_last_visit end desc nulls last,
    case when p_segment = 'setia' then b.visit_count end desc,
    case when p_segment = 'ulang_tahun' then extract(day from b.birth_date) end asc,
    b.last_visit_at desc nulls last, b.name
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end;
$$;

-- Counts for the stat cards and the Super Admin dashboard card.
create or replace function public.customer_segment_counts(p_days int default null)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_days  int := coalesce(p_days, public.crm_setting('crm_winback_days', 30));
  v_loyal int := public.crm_setting('crm_loyal_visits', 5);
  v_res   jsonb;
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'semua',       count(*),
    'belum_balik', count(*) filter (where ok and s.visit_count >= 1 and s.days_since_last_visit >= v_days),
    'setia',       count(*) filter (where ok and s.visit_count >= v_loyal),
    'sekali',      count(*) filter (where ok and s.visit_count = 1 and s.days_since_last_visit >= v_days),
    'ulang_tahun', count(*) filter (where ok and extract(month from c.birth_date) = extract(month from public.today_wib())),
    'tanpa_izin',  count(*) filter (where not ok),
    'days',        v_days,
    'loyal',       v_loyal
  ) into v_res
  from customers c
  join v_customer_stats s on s.customer_id = c.id
  cross join lateral (select c.marketing_consent and c.opt_out_at is null as ok) k;
  return v_res;
end;
$$;

-- Visit history of one customer: date, services, barber, total, payment method. No commission.
create or replace function public.customer_visits(p_customer_id uuid, p_limit int default 50)
returns table (
  transaction_id  uuid,
  trx_at          timestamptz,
  services        text,
  barber          text,
  total           numeric,
  payment_method  text
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;
  return query
  select t.id, t.trx_at,
         (select string_agg(ti.service_name || case when ti.qty > 1 then ' x' || ti.qty else '' end, ', '
                            order by ti.service_name)
            from transaction_items ti where ti.transaction_id = t.id),
         b.name, t.total, pm.name
  from barber_transactions t
  join barbers b on b.id = t.barber_id
  left join payment_methods pm on pm.id = t.payment_method_id
  where t.customer_id = p_customer_id
  order by t.trx_at desc
  limit least(greatest(p_limit, 1), 200);
end;
$$;

revoke execute on function public.crm_setting(text, int) from public, anon;
grant execute on function public.crm_setting(text, int) to authenticated;
revoke execute on function public.customer_list(text, text, int, int, int) from public, anon;
grant execute on function public.customer_list(text, text, int, int, int) to authenticated;
revoke execute on function public.customer_segment_counts(int) from public, anon;
grant execute on function public.customer_segment_counts(int) to authenticated;
revoke execute on function public.customer_visits(uuid, int) from public, anon;
grant execute on function public.customer_visits(uuid, int) to authenticated;


-- =====================================================================
-- 6. Kasir: create_barber_transaction gains p_customer_id (optional, default null)
-- =====================================================================
-- Same body as migration 20261213 plus: the customer must exist (RLS), QRIS orders must carry the same
-- customer as their charge, an empty name takes the customer's name, and customer_id is stored.
-- Commission, totals and catalog prices are still set by the existing triggers. Still security invoker.

drop function if exists public.create_barber_transaction(uuid, uuid, text, jsonb, text, uuid, text);

create or replace function public.create_barber_transaction(
  p_barber_id         uuid,
  p_payment_method_id uuid,
  p_customer_name     text,
  p_items             jsonb,
  p_proof_path        text default null,
  p_booking_id        uuid default null,
  p_midtrans_order_id text default null,
  p_customer_id       uuid default null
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
  v_customer text;
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;

  -- Optional customer (migration 20261214). RLS: kasir and Super Admin read customers.
  if p_customer_id is not null then
    select name into v_customer from customers where id = p_customer_id;
    if not found then
      raise exception 'Pelanggan tidak ditemukan';
    end if;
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
       or v_name is distinct from v_mp.customer_name
       or p_customer_id is distinct from v_mp.customer_id then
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

  -- A chosen customer fills an empty name (snapshot, like before: customer_name stays the label on receipts).
  v_name := coalesce(v_name, v_customer);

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
  insert into barber_transactions (barber_id, payment_method_id, customer_name, proof_path, customer_id)
  values (p_barber_id, p_payment_method_id, v_name, v_proof, p_customer_id)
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

revoke execute on function public.create_barber_transaction(uuid, uuid, text, jsonb, text, uuid, text, uuid) from public, anon;
grant execute on function public.create_barber_transaction(uuid, uuid, text, jsonb, text, uuid, text, uuid) to authenticated;


-- =====================================================================
-- 7. Starter templates (Super Admin can edit them in Pengaturan)
-- =====================================================================
insert into public.message_templates (name, kind, body) values
  ('Kangen cukur', 'winback',
   'Halo {nama}, sudah {hari} hari sejak terakhir cukur di TRJ Barbershop. Mau dirapikan lagi? Balas pesan ini untuk atur jadwal, {barber} siap melayani. Balas STOP jika tidak ingin menerima pesan seperti ini.'),
  ('Terima kasih pelanggan setia', 'loyal',
   'Halo {nama}, terima kasih sudah setia cukur di TRJ Barbershop. Sampai jumpa di kunjungan berikutnya untuk {layanan} favoritmu. Balas STOP jika tidak ingin menerima pesan seperti ini.'),
  ('Ucapan ulang tahun', 'birthday',
   'Selamat ulang tahun, {nama}! Semoga sehat dan sukses selalu. Salam hangat dari TRJ Barbershop. Balas STOP jika tidak ingin menerima pesan seperti ini.')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

commit;
