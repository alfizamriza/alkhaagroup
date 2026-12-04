-- =====================================================================
-- Tahap 6: public booking
--   1. Capacity per time slot = number of active barbers. A "Siapa saja" booking (barber_id null)
--      takes one place; a specific barber is unavailable once booked at that time.
--   2. booked_slots() now returns the FULL slots for the selection (not every booked time).
--   3. Rate limit per client IP (hash only) for bookings sent by the /booking Server Action.
--   4. create_booking() is no longer executable by anon. The public page sends bookings through a
--      Server Action (Turnstile check + IP hash) that calls it with the secret key. Staff
--      (authenticated with an active profile) may still call it directly.
-- Run once in the SQL Editor. Idempotent.
-- =====================================================================

-- ---------- 1. Booking attempts per IP (successful bookings only) ----------
-- One row per booking made through the public page. No IP is stored, only an HMAC made on the
-- server. RLS on with no policy: only security definer functions and service_role reach it.
create table if not exists public.booking_attempts (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  ip_hash    text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index if not exists booking_attempts_ip_idx on public.booking_attempts (ip_hash, created_at);
alter table public.booking_attempts enable row level security;
revoke all on public.booking_attempts from anon, authenticated;

-- ---------- 2. Full slots for a date and an optional barber ----------
create or replace function public.booked_slots(p_date date, p_barber uuid default null)
returns setof time
language sql stable security definer
set search_path = public
as $$
  with cap as (
    select count(*)::int as n from barbers where is_active
  ),
  taken as (
    select booking_time, count(*)::int as n, bool_or(barber_id = p_barber) as mine
    from bookings
    where booking_date = p_date
      and status in ('menunggu', 'dikonfirmasi')
    group by booking_time
  )
  select t.booking_time
  from taken t, cap
  where t.n >= cap.n or coalesce(t.mine, false)
  order by 1
$$;

-- ---------- 3. create_booking with capacity and IP limit ----------
drop function if exists public.create_booking(text, text, uuid, uuid, date, time, text);

create or replace function public.create_booking(
  p_name    text,
  p_phone   text,
  p_service uuid,
  p_barber  uuid,
  p_date    date,
  p_time    time,
  p_notes   text default null,
  p_ip_hash text default null
)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_phone   text := regexp_replace(coalesce(p_phone, ''), '[\s\-]', '', 'g');
  v_open    time;
  v_close   time;
  v_slot    int;
  v_maxdays int;
  v_cap     int;
  v_taken   int;
  v_id      uuid;
begin
  -- Caller: the /booking Server Action (service_role + IP hash) or staff with an active profile.
  if coalesce(auth.role(), '') = 'service_role' then
    if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'Permintaan booking tidak valid' using errcode = '22023';
    end if;
  elsif public.app_role() is null then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;

  v_open    := (select (value #>> '{}')::time from app_settings where key = 'open_time');
  v_close   := (select (value #>> '{}')::time from app_settings where key = 'close_time');
  v_slot    := coalesce((select (value #>> '{}')::int from app_settings where key = 'slot_minutes'), 30);
  v_maxdays := coalesce((select (value #>> '{}')::int from app_settings where key = 'booking_max_days_ahead'), 30);

  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 80 then
    raise exception 'Nama tidak valid';
  end if;
  if v_phone !~ '^\+?[0-9]{8,15}$' then
    raise exception 'Nomor WhatsApp tidak valid';
  end if;
  if not exists (select 1 from services where id = p_service and is_active and not is_addon) then
    raise exception 'Layanan tidak tersedia';
  end if;
  if p_barber is not null and not exists (select 1 from barbers where id = p_barber and is_active) then
    raise exception 'Tukang cukur tidak tersedia';
  end if;
  if p_date is null or p_time is null then
    raise exception 'Tanggal dan jam wajib diisi';
  end if;
  if p_date < public.today_wib() or p_date > public.today_wib() + v_maxdays then
    raise exception 'Tanggal booking di luar rentang yang diperbolehkan';
  end if;
  if p_date = public.today_wib() and p_time <= (now() at time zone 'Asia/Jakarta')::time then
    raise exception 'Jam booking sudah lewat';
  end if;
  if p_time < v_open or p_time >= v_close then
    raise exception 'Jam booking di luar jam buka';
  end if;
  -- Only the slot grid shown on the page (open_time + n * slot_minutes).
  if (extract(epoch from (p_time - v_open))::int / 60) % v_slot <> 0 then
    raise exception 'Jam booking tidak sesuai jadwal slot';
  end if;
  if length(coalesce(p_notes, '')) > 300 then
    raise exception 'Catatan terlalu panjang';
  end if;

  -- One booking at a time per slot, so two customers cannot both take the last place.
  perform pg_advisory_xact_lock(hashtext('booking:' || p_date::text || ' ' || p_time::text));

  -- Anti-spam: max 3 active bookings per number
  if (select count(*) from bookings
      where customer_phone = v_phone and status in ('menunggu', 'dikonfirmasi')) >= 3 then
    raise exception 'Batas booking aktif untuk nomor ini sudah tercapai';
  end if;

  -- Anti-spam: max 5 bookings per hour from one IP (public page only)
  if p_ip_hash is not null then
    delete from booking_attempts where created_at < now() - interval '2 days';
    if (select count(*) from booking_attempts
        where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 5 then
      raise exception 'Terlalu banyak booking dari perangkat ini';
    end if;
  end if;

  -- The chosen barber must be free at that time
  if p_barber is not null and exists (
    select 1 from bookings
    where barber_id = p_barber and booking_date = p_date and booking_time = p_time
      and status in ('menunggu', 'dikonfirmasi')
  ) then
    raise exception 'Jam tersebut sudah dibooking';
  end if;

  -- Capacity: active bookings at that time (with or without barber) < active barbers
  select count(*) into v_cap from barbers where is_active;
  select count(*) into v_taken from bookings
  where booking_date = p_date and booking_time = p_time and status in ('menunggu', 'dikonfirmasi');
  if v_taken >= v_cap then
    raise exception 'Jam tersebut sudah penuh';
  end if;

  insert into bookings (customer_name, customer_phone, service_id, barber_id,
                        booking_date, booking_time, notes)
  values (trim(p_name), v_phone, p_service, p_barber, p_date, p_time, nullif(trim(p_notes), ''))
  returning id into v_id;

  if p_ip_hash is not null then
    insert into booking_attempts (booking_id, ip_hash) values (v_id, p_ip_hash);
  end if;

  return v_id;
end;
$$;

revoke all on function public.create_booking(text, text, uuid, uuid, date, time, text, text) from public, anon;
grant execute on function public.create_booking(text, text, uuid, uuid, date, time, text, text) to authenticated, service_role;
-- booked_slots and booking_config stay public (no personal data).
revoke all on function public.booked_slots(date, uuid) from public;
grant execute on function public.booked_slots(date, uuid) to anon, authenticated;
