-- =====================================================================
-- ALKHAA GROUP - Skema Database Supabase (PostgreSQL)
-- Sistem pembukuan Kost + Barbershop | v1.0
--
-- Cara pakai:
--   1. Buka Supabase > SQL Editor > New query
--   2. Tempel seluruh file ini, lalu Run (cukup SEKALI pada project baru)
--   3. Buat user pertama lewat Authentication > Users, lalu jalankan
--      perintah "Bootstrap Super Admin" di bagian paling bawah
--   4. Matikan pendaftaran publik: Authentication > Providers > Email >
--      nonaktifkan "Allow new users to sign up"
--
-- Isi:
--   1. Tipe enum
--   2. Fungsi bantu
--   3. Tabel
--   4. Trigger (komisi, total, status tagihan, status kamar, stok, log)
--   5. Fungsi booking publik (tanpa login)
--   6. View (laporan + data publik)
--   7. Row Level Security per role
--   8. Storage bucket + policy
--   9. Data awal (katalog TRJ, metode bayar, kategori)
-- =====================================================================


-- =====================================================================
-- 1. TIPE ENUM
-- =====================================================================
create type public.user_role      as enum ('super_admin', 'kasir_barber', 'admin_kost');
create type public.business_type  as enum ('kost', 'barber');
create type public.room_status    as enum ('kosong', 'terisi', 'perbaikan');
create type public.rent_period    as enum ('bulanan', 'tahunan');
create type public.tenant_status  as enum ('aktif', 'selesai');
create type public.invoice_status as enum ('belum_bayar', 'sebagian', 'lunas');
create type public.commission_type as enum ('persen', 'nominal_per_layanan', 'gaji_tetap');
create type public.booking_status as enum ('menunggu', 'dikonfirmasi', 'ditolak', 'selesai', 'batal');
create type public.stock_movement_type as enum ('masuk', 'keluar', 'koreksi');
create type public.media_kind     as enum ('foto', 'dokumen');


-- =====================================================================
-- 2. FUNGSI BANTU
-- =====================================================================

-- Role user yang sedang login (null jika tidak login / akun nonaktif)
create or replace function public.app_role()
returns public.user_role
language plpgsql stable security definer
set search_path = public
as $$
begin
  return (select role from public.profiles where id = auth.uid() and is_active);
end;
$$;

-- Isi kolom updated_at otomatis
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Tanggal hari ini (zona waktu Aceh/Jakarta)
create or replace function public.today_wib()
returns date
language sql stable
as $$
  select (now() at time zone 'Asia/Jakarta')::date
$$;


-- =====================================================================
-- 3. TABEL
-- =====================================================================

-- ---------- Pengguna ----------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null,
  role        public.user_role not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------- Master umum ----------
create table public.payment_methods (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  is_active  boolean not null default true,
  requires_proof boolean not null default false,  -- kasir wajib foto bukti bayar (QRIS, transfer)
  -- 'midtrans' = paid through Midtrans QRIS only (create_barber_transaction checks). Migration 20261212.
  gateway    text check (gateway is null or gateway = 'midtrans')
);
create unique index payment_methods_gateway_uq on public.payment_methods (gateway) where gateway is not null;

create table public.expense_categories (
  id         uuid primary key default gen_random_uuid(),
  business   public.business_type not null,
  name       text not null,
  is_active  boolean not null default true,
  unique (business, name)
);

create table public.app_settings (
  key    text primary key,
  value  jsonb not null
);

-- ---------- Kost: kamar ----------
create table public.room_types (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  description text,
  base_price  numeric(12,2) not null default 0 check (base_price >= 0),
  base_period public.rent_period not null default 'bulanan',
  is_active   boolean not null default true
);

create table public.facilities (
  id    uuid primary key default gen_random_uuid(),
  name  text not null unique
);

create table public.rooms (
  id            uuid primary key default gen_random_uuid(),
  room_number   text not null unique,
  floor         int not null default 1 check (floor >= 1),   -- lantai (untuk denah)
  sort_order    int not null default 0,                      -- urutan tampil di denah
  room_type_id  uuid references public.room_types(id) on delete set null,
  price         numeric(12,2) not null check (price >= 0),
  price_period  public.rent_period not null default 'bulanan',
  status        public.room_status not null default 'kosong',
  description   text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.room_facilities (
  room_id      uuid not null references public.rooms(id) on delete cascade,
  facility_id  uuid not null references public.facilities(id) on delete cascade,
  primary key (room_id, facility_id)
);

-- ---------- Kost: penghuni, tagihan, pembayaran ----------
create table public.tenants (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  phone       text,
  room_id     uuid not null references public.rooms(id),
  start_date  date not null,
  end_date    date,
  deposit     numeric(12,2) not null default 0 check (deposit >= 0),
  status      public.tenant_status not null default 'aktif',
  notes       text,
  created_by  uuid default auth.uid() references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  constraint tenants_end_date_when_done check (status = 'aktif' or end_date is not null)
);
-- Satu kamar hanya boleh punya satu penghuni aktif
create unique index tenants_one_active_per_room
  on public.tenants (room_id) where status = 'aktif';

create table public.rent_invoices (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  room_id       uuid not null references public.rooms(id),
  period_start  date not null,
  period_end    date not null,
  amount        numeric(12,2) not null check (amount >= 0),
  due_date      date not null,
  status        public.invoice_status not null default 'belum_bayar',
  notes         text,
  created_by    uuid default auth.uid() references public.profiles(id),
  created_at    timestamptz not null default now(),
  -- "Batalkan" by Super Admin (correct_cancel_rent_invoice). Migration 20261210.
  cancelled_at  timestamptz,
  cancel_reason text,
  cancelled_by  uuid references public.profiles(id),
  unique (tenant_id, period_start),
  check (period_end >= period_start),
  constraint rent_invoices_cancel_chk check ((cancelled_at is null) = (cancel_reason is null))
);

create table public.rent_payments (
  id                 uuid primary key default gen_random_uuid(),
  invoice_id         uuid not null references public.rent_invoices(id) on delete cascade,
  paid_at            date not null default public.today_wib(),
  amount             numeric(12,2) not null check (amount > 0),
  payment_method_id  uuid references public.payment_methods(id),
  proof_path         text,
  notes              text,
  created_by         uuid default auth.uid() references public.profiles(id),
  created_at         timestamptz not null default now(),
  constraint rent_payments_proof_path_chk check (proof_path is null or proof_path like 'kost/proofs/%')
);

-- ---------- Barber: layanan & tukang cukur ----------
create table public.service_categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  sort_order  int not null default 0
);

create table public.services (
  id                 uuid primary key default gen_random_uuid(),
  category_id        uuid not null references public.service_categories(id),
  name               text not null,
  description        text,
  price              numeric(12,2) not null check (price >= 0),
  is_flexible_price  boolean not null default false,  -- kasir boleh ubah harga (mis. Hair Coloring)
  is_addon           boolean not null default false,  -- layanan tambahan (add-on)
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (category_id, name)
);

create table public.barbers (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  phone            text,
  photo_path       text,
  commission_type  public.commission_type not null default 'persen',
  commission_value numeric(12,2) not null default 0 check (commission_value >= 0),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Bagi hasil khusus per kategori layanan (opsional, menimpa pengaturan default tukang cukur)
create table public.barber_category_commissions (
  barber_id        uuid not null references public.barbers(id) on delete cascade,
  category_id      uuid not null references public.service_categories(id) on delete cascade,
  commission_type  public.commission_type not null,
  commission_value numeric(12,2) not null default 0 check (commission_value >= 0),
  primary key (barber_id, category_id)
);

-- ---------- Barber: booking (diisi pelanggan tanpa login) ----------
create table public.bookings (
  id              uuid primary key default gen_random_uuid(),
  customer_name   text not null,
  customer_phone  text not null,
  service_id      uuid not null references public.services(id),
  barber_id       uuid references public.barbers(id),
  booking_date    date not null,
  booking_time    time not null,
  status          public.booking_status not null default 'menunggu',
  notes           text,
  transaction_id  uuid,  -- diisi saat booking dijadikan transaksi kasir
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index bookings_date_idx on public.bookings (booking_date, booking_time);
create index bookings_phone_idx on public.bookings (customer_phone, status);

-- ---------- Barber: transaksi kasir ----------
create table public.barber_transactions (
  id                 uuid primary key default gen_random_uuid(),
  trx_at             timestamptz not null default now(),
  barber_id          uuid not null references public.barbers(id),
  payment_method_id  uuid references public.payment_methods(id),
  customer_name      text,
  total              numeric(12,2) not null default 0,  -- dihitung otomatis dari item
  booking_id         uuid references public.bookings(id),
  notes              text,
  proof_path         text,  -- bucket media: barber/proofs/{userId}/{uuid}.webp
  created_by         uuid not null default auth.uid() references public.profiles(id),
  created_at         timestamptz not null default now(),
  constraint barber_transactions_proof_path_chk
    check (proof_path is null or proof_path like 'barber/proofs/%')
);
create index barber_trx_at_idx on public.barber_transactions (trx_at);
create index barber_trx_barber_idx on public.barber_transactions (barber_id, trx_at);

alter table public.bookings
  add constraint bookings_transaction_fk
  foreign key (transaction_id) references public.barber_transactions(id) on delete set null;
create unique index if not exists bookings_transaction_id_key
  on public.bookings (transaction_id) where transaction_id is not null;

create table public.transaction_items (
  id                 uuid primary key default gen_random_uuid(),
  transaction_id     uuid not null references public.barber_transactions(id) on delete cascade,
  service_id         uuid not null references public.services(id),
  service_name       text,                                   -- snapshot, diisi trigger
  price              numeric(12,2),                          -- harga satuan; diisi/dikunci trigger
  qty                int not null default 1 check (qty > 0),
  commission_amount  numeric(12,2) not null default 0        -- dihitung trigger
);
create index transaction_items_trx_idx on public.transaction_items (transaction_id);

-- ---------- Stok bahan (dikelola Super Admin) ----------
create table public.stock_items (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  unit          text not null default 'pcs',
  quantity      numeric(12,2) not null default 0,
  min_quantity  numeric(12,2) not null default 0,
  is_active     boolean not null default true
);

create table public.stock_movements (
  id             uuid primary key default gen_random_uuid(),
  item_id        uuid not null references public.stock_items(id) on delete cascade,
  movement_type  public.stock_movement_type not null,
  qty            numeric(12,2) not null check (qty <> 0),  -- koreksi: selisih (+/-)
  notes          text,
  created_by     uuid default auth.uid() references public.profiles(id),
  created_at     timestamptz not null default now()
);

-- ---------- Pengeluaran ----------
create table public.expenses (
  id            uuid primary key default gen_random_uuid(),
  business      public.business_type not null,
  category_id   uuid references public.expense_categories(id),
  amount        numeric(12,2) not null check (amount > 0),
  expense_date  date not null default public.today_wib(),
  description   text,
  receipt_path  text,
  created_by    uuid not null default auth.uid() references public.profiles(id),
  created_at    timestamptz not null default now()
);
create index expenses_date_idx on public.expenses (business, expense_date);

-- ---------- Foto & dokumen ----------
-- ref_table/ref_id menunjuk ke objek terkait (mis. 'tenants', 'rooms', 'barbers').
-- ref_id boleh kosong untuk foto galeri umum usaha.
create table public.media_files (
  id            uuid primary key default gen_random_uuid(),
  business      public.business_type not null,
  kind          public.media_kind not null default 'foto',
  ref_table     text,
  ref_id        uuid,
  storage_path  text not null,
  caption       text,
  uploaded_by   uuid not null default auth.uid() references public.profiles(id),
  created_at    timestamptz not null default now()
);
create index media_files_ref_idx on public.media_files (ref_table, ref_id);

-- ---------- Log aktivitas ----------
create table public.activity_logs (
  id          bigint generated always as identity primary key,
  user_id     uuid,
  action      text not null,          -- INSERT / UPDATE / DELETE
  table_name  text not null,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index activity_logs_created_idx on public.activity_logs (created_at desc);
create index activity_logs_table_idx on public.activity_logs (table_name, created_at desc);
create index activity_logs_user_idx  on public.activity_logs (user_id, created_at desc);

-- Trigger updated_at
create trigger trg_rooms_updated     before update on public.rooms     for each row execute function public.set_updated_at();
create trigger trg_tenants_updated   before update on public.tenants   for each row execute function public.set_updated_at();
create trigger trg_services_updated  before update on public.services  for each row execute function public.set_updated_at();
create trigger trg_barbers_updated   before update on public.barbers   for each row execute function public.set_updated_at();
create trigger trg_bookings_updated  before update on public.bookings  for each row execute function public.set_updated_at();


-- =====================================================================
-- 4. TRIGGER BISNIS
-- =====================================================================

-- ---------- 4.1 Item transaksi: snapshot nama, kunci harga, hitung komisi ----------
create or replace function public.prepare_transaction_item()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_service   public.services%rowtype;
  v_barber_id uuid;
  v_type      public.commission_type;
  v_value     numeric;
begin
  select * into v_service from services where id = new.service_id;
  if not found then
    raise exception 'Layanan tidak ditemukan';
  end if;

  new.service_name := v_service.name;

  -- Harga hanya boleh diubah kasir jika layanan bertanda harga fleksibel
  if v_service.is_flexible_price then
    new.price := coalesce(new.price, v_service.price);
  else
    new.price := v_service.price;
  end if;

  select barber_id into v_barber_id
  from barber_transactions where id = new.transaction_id;

  -- Bagi hasil: pengaturan per kategori menimpa pengaturan default tukang cukur
  select c.commission_type, c.commission_value into v_type, v_value
  from barber_category_commissions c
  where c.barber_id = v_barber_id and c.category_id = v_service.category_id;

  if not found then
    select b.commission_type, b.commission_value into v_type, v_value
    from barbers b where b.id = v_barber_id;
  end if;

  new.commission_amount := case v_type
    when 'persen'              then round(new.price * new.qty * v_value / 100, 2)
    when 'nominal_per_layanan' then round(v_value * new.qty, 2)
    else 0   -- gaji_tetap: tidak ada komisi per transaksi
  end;

  return new;
end;
$$;

create trigger trg_prepare_transaction_item
  before insert or update on public.transaction_items
  for each row execute function public.prepare_transaction_item();

-- ---------- 4.2 Total transaksi dihitung ulang dari item ----------
create or replace function public.refresh_transaction_total()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  v_id := case when tg_op = 'DELETE' then old.transaction_id else new.transaction_id end;
  update barber_transactions
  set total = coalesce((select sum(price * qty) from transaction_items where transaction_id = v_id), 0)
  where id = v_id;
  return null;
end;
$$;

create trigger trg_refresh_transaction_total
  after insert or update or delete on public.transaction_items
  for each row execute function public.refresh_transaction_total();

-- ---------- 4.2b Transaksi wajib berisi minimal satu item (dicek saat commit) ----------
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

-- ---------- 4.3 Status tagihan kost mengikuti total pembayaran ----------
create or replace function public.refresh_invoice_status()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_id    uuid;
  v_paid  numeric;
  v_total numeric;
begin
  v_id := case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end;
  select coalesce(sum(amount), 0) into v_paid from rent_payments where invoice_id = v_id;
  select amount into v_total from rent_invoices where id = v_id;

  update rent_invoices
  set status = case
    when v_paid <= 0       then 'belum_bayar'::invoice_status
    when v_paid >= v_total then 'lunas'::invoice_status
    else 'sebagian'::invoice_status
  end
  where id = v_id;
  return null;
end;
$$;

create trigger trg_refresh_invoice_status
  after insert or update or delete on public.rent_payments
  for each row execute function public.refresh_invoice_status();

-- Status is always derived from payments, for every role: a manual write of status is overwritten.
-- Migration: supabase/migrations/20261208_rent_invoices_payments.sql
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

create trigger trg_derive_invoice_status
  before insert or update on public.rent_invoices
  for each row execute function public.derive_invoice_status();

-- A payment may not exceed what is left on the invoice (no credit balance); invoice row locked.
-- A cancelled invoice cannot be paid (migration 20261210).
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

create trigger trg_guard_rent_payment
  before insert or update on public.rent_payments
  for each row execute function public.guard_rent_payment();

-- QRIS Midtrans (payment_methods.gateway) is for the barber kasir only (migration 20261213).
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

create trigger trg_guard_rent_payment_method
  before insert or update of payment_method_id on public.rent_payments
  for each row execute function public.guard_rent_payment_method();

-- Invoices are created only here (amount = room price). Periods anchored to start_date
-- (start + n months/years); every period starting on or before today + 7 and not after end_date;
-- periods that ended before the tenant was entered are skipped. Idempotent.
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

-- ---------- 4.4 Status kamar mengikuti penghuni ----------
create or replace function public.sync_room_status()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    if not exists (select 1 from tenants where room_id = old.room_id and status = 'aktif') then
      update rooms set status = 'kosong'
      where id = old.room_id and status = 'terisi';
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    if new.status = 'aktif' then
      update rooms set status = 'terisi' where id = new.room_id;
    end if;
  end if;

  return null;
end;
$$;

create trigger trg_sync_room_status
  after insert or update or delete on public.tenants
  for each row execute function public.sync_room_status();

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

-- ---------- 4.5 Stok bertambah/berkurang sesuai pergerakan ----------
create or replace function public.apply_stock_movement()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  update stock_items
  set quantity = quantity + case new.movement_type
    when 'masuk'  then new.qty
    when 'keluar' then -new.qty
    else new.qty   -- koreksi: qty = selisih bertanda
  end
  where id = new.item_id;
  return new;
end;
$$;

create trigger trg_apply_stock_movement
  after insert on public.stock_movements
  for each row execute function public.apply_stock_movement();

-- ---------- 4.6 Log aktivitas ----------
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
    -- id, or key (app_settings), or room_id:facility_id (room_facilities). Migration 20261209.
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
  foreach t in array array[
    'profiles', 'payment_methods', 'expense_categories', 'room_types', 'rooms',
    'tenants', 'rent_invoices', 'rent_payments', 'service_categories', 'services',
    'barbers', 'barber_category_commissions', 'bookings', 'barber_transactions',
    'transaction_items', 'stock_items', 'stock_movements', 'expenses', 'media_files',
    'app_settings', 'facilities', 'room_facilities'
  ]
  loop
    execute format(
      'create trigger trg_log_%1$s after insert or update or delete on public.%1$I
       for each row execute function public.log_changes()', t);
  end loop;
end;
$$;


-- =====================================================================
-- 5. FUNGSI BOOKING PUBLIK (pelanggan tanpa login)
--    Pelanggan TIDAK diberi akses langsung ke tabel. Semua lewat fungsi ini.
-- =====================================================================

-- Konfigurasi booking (jam buka, durasi slot)
create or replace function public.booking_config()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'open_time',    (select value #>> '{}' from app_settings where key = 'open_time'),
    'close_time',   (select value #>> '{}' from app_settings where key = 'close_time'),
    'slot_minutes', (select (value #>> '{}')::int from app_settings where key = 'slot_minutes'),
    'max_days_ahead', (select (value #>> '{}')::int from app_settings where key = 'booking_max_days_ahead')
  )
$$;

-- Migration 20261211: capacity per slot, IP limit, create_booking only via the /booking Server Action
-- (service_role + IP hash) or staff. anon keeps booking_config() and booked_slots() only.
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
revoke all on function public.booking_config() from public;
grant execute on function public.booked_slots(date, uuid) to anon, authenticated;
grant execute on function public.booking_config() to anon, authenticated;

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

-- ---------- Kasir: simpan transaksi (header lalu item, atomik; security invoker: RLS berlaku) ----------
-- p_customer_id: migration 20261214 (customers table: section 7d).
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
-- 6. VIEW
-- =====================================================================

-- ---------- 6.1 Data publik untuk halaman booking (tanpa komisi/data internal) ----------
create view public.public_service_categories as
  select id, name, sort_order from public.service_categories;

create view public.public_services as
  select id, category_id, name, description, price, is_flexible_price
  from public.services
  where is_active and not is_addon;

create view public.public_barbers as
  select id, name, photo_path from public.barbers where is_active;

grant select on public.public_service_categories, public.public_services, public.public_barbers
  to anon, authenticated;

-- ---------- 6.2 Daftar tukang cukur untuk kasir (tanpa kolom komisi) ----------
create view public.barbers_pick as
  select id, name, photo_path, is_active
  from public.barbers
  where public.app_role() in ('super_admin', 'kasir_barber');

grant select on public.barbers_pick to authenticated;

-- ---------- 6.3 Laporan (mengikuti RLS pemanggil: security_invoker) ----------
-- Tagihan kost + sisa tagihan + penanda telat
create view public.v_rent_invoices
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
  where i.cancelled_at is null;  -- cancelled invoices are not listed (migration 20261210)

-- Rekap komisi per tukang cukur per hari
create view public.v_barber_daily
with (security_invoker = true) as
  select
    (t.trx_at at time zone 'Asia/Jakarta')::date as trx_date,
    t.barber_id,
    b.name as barber_name,
    count(distinct t.id)       as jumlah_transaksi,
    sum(i.price * i.qty)       as pendapatan,
    sum(i.commission_amount)   as komisi
  from public.barber_transactions t
  join public.transaction_items i on i.transaction_id = t.id
  join public.barbers b on b.id = t.barber_id
  group by 1, t.barber_id, b.name;

-- Ringkasan bulanan: pemasukan, pengeluaran, laba per usaha
create view public.v_monthly_summary
with (security_invoker = true) as
  with income as (
    select 'barber'::public.business_type as business,
           date_trunc('month', trx_at at time zone 'Asia/Jakarta')::date as month,
           sum(total) as amount
    from public.barber_transactions group by 2
    union all
    select 'kost'::public.business_type,
           date_trunc('month', paid_at)::date,
           sum(amount)
    from public.rent_payments group by 2
  ),
  spend as (
    select business, date_trunc('month', expense_date)::date as month, sum(amount) as amount
    from public.expenses group by 1, 2
  )
  select
    coalesce(i.business, s.business) as business,
    coalesce(i.month, s.month)       as month,
    coalesce(i.amount, 0)            as pemasukan,
    coalesce(s.amount, 0)            as pengeluaran,
    coalesce(i.amount, 0) - coalesce(s.amount, 0) as laba
  from income i
  full join spend s on s.business = i.business and s.month = i.month;

-- Stok di bawah batas minimum
create view public.v_low_stock
with (security_invoker = true) as
  select id, name, unit, quantity, min_quantity
  from public.stock_items
  where is_active and quantity <= min_quantity;


-- ---------- 6.4 Fungsi laporan (Super Admin saja, 42501 untuk role lain; migration 20261209) ----------
-- SECURITY INVOKER: RLS pemanggil tetap berlaku. Tanggal WIB. Rentang maksimal 366 hari.

-- Shared guard: role, valid range, max 366 days.
create or replace function public.report_guard(p_from date, p_to date)
returns void
language plpgsql stable security invoker
set search_path = public
as $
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
$;

-- Income, expense, profit per business.
create or replace function public.report_totals(p_from date, p_to date)
returns table (business public.business_type, pemasukan numeric, pengeluaran numeric, laba numeric)
language plpgsql stable security invoker
set search_path = public
as $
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
$;

-- Trend per day or per month, every period present (zeros included).
create or replace function public.report_trend(p_from date, p_to date, p_grain text)
returns table (period date, business public.business_type, pemasukan numeric, pengeluaran numeric)
language plpgsql stable security invoker
set search_path = public
as $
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
$;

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
as $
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
$;

-- Per service (name snapshot from the item).
create or replace function public.report_services(p_from date, p_to date)
returns table (service_name text, category_name text, qty bigint, pendapatan numeric)
language plpgsql stable security invoker
set search_path = public
as $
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
$;

-- Per business and payment method.
create or replace function public.report_payment_methods(p_from date, p_to date)
returns table (business public.business_type, method_name text, jumlah bigint, nominal numeric)
language plpgsql stable security invoker
set search_path = public
as $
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
$;

-- Rent payments per room (active rooms always listed; inactive ones only if paid in range).
create or replace function public.report_kost_rooms(p_from date, p_to date)
returns table (room_id uuid, room_number text, jumlah bigint, nominal numeric)
language plpgsql stable security invoker
set search_path = public
as $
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
$;

-- Expenses per business and category.
create or replace function public.report_expense_categories(p_from date, p_to date)
returns table (business public.business_type, category_name text, jumlah bigint, nominal numeric)
language plpgsql stable security invoker
set search_path = public
as $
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
$;

-- Occupancy: occupied room-days / available room-days, active rooms only.
-- The range end is capped at today (future days are not counted).
-- A room-day is occupied when a tenant lived there that day (active, or ended on/after that day).
create or replace function public.report_occupancy(p_from date, p_to date)
returns table (kamar int, hari int, hari_kamar_tersedia bigint, hari_kamar_terisi bigint, tingkat numeric)
language plpgsql stable security invoker
set search_path = public
as $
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
$;

-- Execute: logged-in users only (the guard rejects every role except super_admin).
do $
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
$;


-- Denah kost: kamar + penghuni aktif + penanda tagihan telat
create view public.v_room_map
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


-- =====================================================================
-- 7. ROW LEVEL SECURITY
-- =====================================================================

-- Aktifkan RLS di semua tabel + Super Admin boleh semuanya
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'payment_methods', 'expense_categories', 'app_settings',
    'room_types', 'facilities', 'rooms', 'room_facilities',
    'tenants', 'rent_invoices', 'rent_payments',
    'service_categories', 'services', 'barbers', 'barber_category_commissions',
    'bookings', 'barber_transactions', 'transaction_items',
    'stock_items', 'stock_movements', 'expenses', 'media_files'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "super_admin_all" on public.%I for all to authenticated
       using (public.app_role() = ''super_admin'')
       with check (public.app_role() = ''super_admin'')', t);
  end loop;
end;
$$;

-- ---------- profiles: user boleh lihat profil sendiri ----------
create policy "profiles_select_self" on public.profiles
  for select to authenticated using (id = auth.uid());

-- ---------- Master umum: semua role aktif boleh membaca ----------
create policy "payment_methods_read" on public.payment_methods
  for select to authenticated using (public.app_role() is not null);
create policy "expense_categories_read" on public.expense_categories
  for select to authenticated using (public.app_role() is not null);
create policy "app_settings_read" on public.app_settings
  for select to authenticated using (public.app_role() is not null);

-- ---------- Kost: master kamar dibaca Admin Kost (ubah hanya Super Admin) ----------
create policy "room_types_read_kost" on public.room_types
  for select to authenticated using (public.app_role() = 'admin_kost');
create policy "facilities_read_kost" on public.facilities
  for select to authenticated using (public.app_role() = 'admin_kost');
create policy "rooms_read_kost" on public.rooms
  for select to authenticated using (public.app_role() = 'admin_kost');
create policy "room_facilities_read_kost" on public.room_facilities
  for select to authenticated using (public.app_role() = 'admin_kost');

-- ---------- Kost: penghuni, tagihan, pembayaran (Admin Kost) ----------
-- Edit/hapus pembayaran hanya Super Admin; Admin Kost cukup mencatat.
create policy "tenants_kost_select" on public.tenants
  for select to authenticated using (public.app_role() = 'admin_kost');
create policy "tenants_kost_insert" on public.tenants
  for insert to authenticated
  with check (public.app_role() = 'admin_kost' and created_by = auth.uid());
create policy "tenants_kost_update" on public.tenants
  for update to authenticated
  using (public.app_role() = 'admin_kost') with check (public.app_role() = 'admin_kost');

create policy "invoices_kost_select" on public.rent_invoices
  for select to authenticated using (public.app_role() = 'admin_kost');
-- No insert/update policy for Admin Kost: invoices come only from generate_rent_invoices();
-- corrections are a Super Admin task. (Migration 20261208.)

create policy "payments_kost_select" on public.rent_payments
  for select to authenticated using (public.app_role() = 'admin_kost');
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

-- ---------- Barber: katalog dibaca Kasir (ubah hanya Super Admin) ----------
create policy "service_categories_read_kasir" on public.service_categories
  for select to authenticated using (public.app_role() = 'kasir_barber');
create policy "services_read_kasir" on public.services
  for select to authenticated using (public.app_role() = 'kasir_barber');
-- Tabel barbers (berisi komisi) TIDAK dibuka untuk kasir; kasir memakai view barbers_pick.

-- ---------- Barber: transaksi (Kasir hanya hari ini, tidak bisa edit/hapus) ----------
create policy "barber_trx_kasir_select" on public.barber_transactions
  for select to authenticated
  using (
    public.app_role() = 'kasir_barber'
    and (trx_at at time zone 'Asia/Jakarta')::date = public.today_wib()
  );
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

create policy "trx_items_kasir_select" on public.transaction_items
  for select to authenticated
  using (
    public.app_role() = 'kasir_barber'
    and exists (select 1 from public.barber_transactions t where t.id = transaction_id)
  );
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

-- ---------- Barber: booking dikelola Kasir (insert hanya lewat create_booking) ----------
create policy "bookings_kasir_select" on public.bookings
  for select to authenticated using (public.app_role() = 'kasir_barber');
-- Kasir changes booking status only through set_booking_status() / create_barber_transaction().

-- ---------- Pengeluaran: per usaha sesuai role ----------
create policy "expenses_kasir_select" on public.expenses
  for select to authenticated
  using (public.app_role() = 'kasir_barber' and business = 'barber');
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

create policy "expenses_kost_select" on public.expenses
  for select to authenticated
  using (public.app_role() = 'admin_kost' and business = 'kost');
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

-- ---------- Foto & dokumen: per usaha sesuai role ----------
create policy "media_kasir_select" on public.media_files
  for select to authenticated
  using (public.app_role() = 'kasir_barber' and business = 'barber');
create policy "media_kasir_insert" on public.media_files
  for insert to authenticated
  with check (
    public.app_role() = 'kasir_barber'
    and business = 'barber'
    and uploaded_by = auth.uid()
    and storage_path like 'barber/%'
  );

create policy "media_kost_select" on public.media_files
  for select to authenticated
  using (public.app_role() = 'admin_kost' and business = 'kost');
create policy "media_kost_insert" on public.media_files
  for insert to authenticated
  with check (
    public.app_role() = 'admin_kost'
    and business = 'kost'
    and uploaded_by = auth.uid()
    and storage_path like 'kost/%'
  );

-- stock_items, stock_movements, profiles(lain), barbers: hanya Super Admin.

-- ---------- Log aktivitas: hanya dibaca Super Admin, tidak bisa diubah siapa pun ----------
-- Baris ditulis hanya oleh log_changes() (security definer). TRUNCATE tidak dijaga RLS,
-- jadi hak tulis juga dicabut. (Migration 20261209.)
alter table public.activity_logs enable row level security;
create policy "activity_logs_admin_select" on public.activity_logs
  for select to authenticated
  using (public.app_role() = 'super_admin');
revoke insert, update, delete, truncate on public.activity_logs from anon, authenticated;


-- =====================================================================
-- 7b. KOREKSI SUPER ADMIN (migration 20261210_corrections.sql)
-- =====================================================================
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

-- security invoker on purpose: current_user must be the caller's role (service_role / authenticated).
create or replace function public.guard_correction()
returns trigger
language plpgsql security invoker
set search_path = public
as $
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
$;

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
as $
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
$;

-- ---------- 4.1 Barber transaction: delete ----------
create or replace function public.correct_delete_transaction(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $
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
$;

-- ---------- 4.2 Barber transaction item: qty / price ----------
-- Price: forced to the current catalog price by prepare_transaction_item unless the service is
-- flexible (then p_price is used). Commission: recomputed with the current rule. Total: refreshed.
create or replace function public.correct_update_transaction_item(p_item_id uuid, p_qty int, p_price numeric, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $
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
$;

-- ---------- 4.3 Rent payment: delete (invoice status follows the existing trigger) ----------
create or replace function public.correct_delete_rent_payment(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $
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
$;

-- ---------- 4.4 Rent invoice: cancel / delete (only without payments) ----------
create or replace function public.correct_cancel_rent_invoice(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $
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
$;

create or replace function public.correct_delete_rent_invoice(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $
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
$;

-- ---------- 4.5 Expense: update / delete ----------
create or replace function public.correct_update_expense(
  p_id uuid, p_category_id uuid, p_amount numeric, p_expense_date date, p_description text, p_reason text
)
returns uuid
language plpgsql security invoker
set search_path = public
as $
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
$;

create or replace function public.correct_delete_expense(p_id uuid, p_reason text)
returns uuid
language plpgsql security invoker
set search_path = public
as $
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
$;

-- ---------- 4.6 Execute rights ----------
do $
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
$;


-- =====================================================================
-- 7c. MIDTRANS QRIS (migration 20261212_midtrans_qris.sql)
--     midtrans_payments is written only by the server (service_role). create_barber_transaction
--     (section above) links a paid order through midtrans_link_transaction().
-- =====================================================================

-- ---------- 2. midtrans_payments ----------
create table public.midtrans_payments (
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
  booking_id              uuid references public.bookings(id) on delete set null,  -- migration 20261213
  qr_url                  text,
  expiry_time             timestamptz,
  raw_payload             jsonb,
  transaction_id          uuid unique references public.barber_transactions(id) on delete set null,
  finalized_at            timestamptz,  -- stays set when a correction later deletes the transaction
  created_by              uuid not null default auth.uid() references public.profiles(id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index midtrans_payments_owner_idx
  on public.midtrans_payments (created_by, status, created_at);
create index midtrans_payments_booking_idx on public.midtrans_payments (booking_id) where booking_id is not null;

create trigger trg_midtrans_payments_updated before update on public.midtrans_payments
  for each row execute function public.set_updated_at();
create trigger trg_log_midtrans_payments after insert or update or delete on public.midtrans_payments
  for each row execute function public.log_changes();

alter table public.midtrans_payments enable row level security;
revoke all on public.midtrans_payments from anon, authenticated;
grant select on public.midtrans_payments to authenticated;
create policy "midtrans_select_own" on public.midtrans_payments
  for select to authenticated
  using (public.app_role() = 'kasir_barber' and created_by = auth.uid());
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


-- =====================================================================
-- 7d. CRM PELANGGAN BARBER (migration 20261214_customers_crm.sql)
--     Kasir and Super Admin only. Kasir stats/history come from the role-checked security definer
--     functions customer_list(), customer_visits(), customer_segment_counts(); kasir RLS on
--     barber_transactions (today only) is unchanged. Phone numbers are masked in activity_logs.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 7d.1. Helpers
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 7d.2. Tables
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 7d.3. Triggers
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 7d.4. RLS and grants
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 7d.5. Stats view (security_invoker) and role-checked functions
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 7d.7. Starter templates (Super Admin can edit them in Pengaturan)
-- ---------------------------------------------------------------------
insert into public.message_templates (name, kind, body) values
  ('Kangen cukur', 'winback',
   'Halo {nama}, sudah {hari} hari sejak terakhir cukur di TRJ Barbershop. Mau dirapikan lagi? Balas pesan ini untuk atur jadwal, {barber} siap melayani. Balas STOP jika tidak ingin menerima pesan seperti ini.'),
  ('Terima kasih pelanggan setia', 'loyal',
   'Halo {nama}, terima kasih sudah setia cukur di TRJ Barbershop. Sampai jumpa di kunjungan berikutnya untuk {layanan} favoritmu. Balas STOP jika tidak ingin menerima pesan seperti ini.'),
  ('Ucapan ulang tahun', 'birthday',
   'Selamat ulang tahun, {nama}! Semoga sehat dan sukses selalu. Salam hangat dari TRJ Barbershop. Balas STOP jika tidak ingin menerima pesan seperti ini.')
on conflict (name) do nothing;


-- ---------------------------------------------------------------------
-- 7d.8. Dashboard card "Pelanggan belum balik" (migration 20261215_customer_winback_card.sql)
--       tab 3_minggu: crm_card_min_days <= days < crm_winback_days; tab 1_bulan: >= crm_winback_days
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value) values ('crm_card_min_days', '21'::jsonb)
on conflict (key) do nothing;

create or replace function public.customer_winback_card(p_tab text, p_limit int default 5)
returns table (
  id                     uuid,
  name                   text,
  days_since_last_visit  int,
  last_service           text,
  last_reminder_at       timestamptz,
  total_count            bigint,
  min_days               int,
  max_days               int
)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_month int := public.crm_setting('crm_winback_days', 30);
  v_min   int := least(public.crm_setting('crm_card_min_days', 21), v_month - 1);
  v_lo    int;
  v_hi    int;  -- inclusive; null = no upper bound
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;
  if p_tab = '3_minggu' then
    v_lo := v_min;
    v_hi := v_month - 1;
  elsif p_tab = '1_bulan' then
    v_lo := v_month;
    v_hi := null;
  else
    raise exception 'Tab tidak dikenal' using errcode = '22023';
  end if;

  return query
  select c.id, c.name, s.days_since_last_visit, lt.services,
         (select max(r.sent_at) from customer_reminders r where r.customer_id = c.id),
         count(*) over (),
         v_lo, v_hi
  from customers c
  join v_customer_stats s on s.customer_id = c.id
  left join lateral (
    select string_agg(ti.service_name, ', ' order by ti.service_name) as services
    from barber_transactions t
    join transaction_items ti on ti.transaction_id = t.id
    where t.id = (select t2.id from barber_transactions t2 where t2.customer_id = c.id order by t2.trx_at desc limit 1)
  ) lt on true
  where c.marketing_consent
    and c.opt_out_at is null
    and s.visit_count >= 1
    and s.days_since_last_visit >= v_lo
    and (v_hi is null or s.days_since_last_visit <= v_hi)
  order by s.days_since_last_visit desc, c.name
  limit least(greatest(p_limit, 1), 50);
end;
$$;

revoke execute on function public.customer_winback_card(text, int) from public, anon;
grant execute on function public.customer_winback_card(text, int) to authenticated;


-- ---------------------------------------------------------------------
-- 7d.9. Booking phone masked in activity_logs (migration 20261216_mask_booking_phone_logs.sql)
--       Replaces the generic log_changes() trigger on bookings. (The migration also masked old log rows.)
-- ---------------------------------------------------------------------
create or replace function public.log_booking_changes()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old) || jsonb_build_object('customer_phone', public.mask_phone(old.customer_phone));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(new) || jsonb_build_object('customer_phone', public.mask_phone(new.customer_phone));
  end if;
  insert into activity_logs (user_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id'), v_old, v_new);
  return null;
end;
$$;

drop trigger if exists trg_log_bookings on public.bookings;
create trigger trg_log_bookings after insert or update or delete on public.bookings
  for each row execute function public.log_booking_changes();


-- =====================================================================
-- 8. STORAGE
--    media   = privat (KTP, perjanjian, bukti bayar, nota)
--    gallery = publik (foto kost, kamar, barber, tukang cukur)
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('media', 'media', false), ('gallery', 'gallery', true)
on conflict (id) do nothing;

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
create policy "media_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and public.app_role() = 'super_admin');

-- Diperlukan agar storage.remove() bisa menghapus file (delete butuh SELECT + DELETE).
-- Migration: supabase/migrations/20261204_gallery_select_policy.sql
create policy "gallery_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'gallery' and public.app_role() is not null);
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
create policy "gallery_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'gallery' and public.app_role() = 'super_admin');
create policy "gallery_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'gallery' and public.app_role() = 'super_admin');


-- =====================================================================
-- 9. DATA AWAL
-- =====================================================================

-- Metode pembayaran
insert into public.payment_methods (name, requires_proof) values
  ('Tunai', false), ('Transfer Bank', true), ('QRIS', true);
insert into public.payment_methods (name, requires_proof, gateway) values
  ('QRIS (Midtrans)', false, 'midtrans');

-- Kategori pengeluaran
insert into public.expense_categories (business, name) values
  ('kost',   'Listrik'),
  ('kost',   'Air'),
  ('kost',   'Kebersihan'),
  ('kost',   'Perawatan & Perbaikan'),
  ('kost',   'Lainnya'),
  ('barber', 'Belanja Bahan'),
  ('barber', 'Perawatan Alat'),
  ('barber', 'Listrik & Air'),
  ('barber', 'Gaji / Bonus'),
  ('barber', 'Lainnya');

-- Pengaturan booking (jam buka sesuai poster TRJ: 10.00 - 22.00 WIB)
insert into public.app_settings (key, value) values
  ('open_time',              to_jsonb('10:00'::text)),
  ('close_time',             to_jsonb('22:00'::text)),
  ('slot_minutes',           to_jsonb('30'::text)),
  ('booking_max_days_ahead', to_jsonb('14'::text)),
  ('rent_due_days',          to_jsonb('5'::text));   -- jatuh tempo tagihan kost = awal periode + N hari

-- Katalog layanan TRJ Barbershop (dapat diubah Super Admin)
insert into public.service_categories (name, sort_order) values
  ('Haircut', 1), ('Combo Deals', 2), ('Treatment', 3), ('Additional Services', 4);

insert into public.services (category_id, name, description, price, is_flexible_price, is_addon)
select c.id, s.name, s.description, s.price, s.flex, s.addon
from (values
  ('Haircut',  'TRJ Cut',              'Hair Cut, Wash, Liquid, Vitamin, Styling', 60000,  false, false),
  ('Haircut',  'TRJ Gentleman',        'Hair Cut, Wash, Scalp, Styling',           80000,  false, false),
  ('Haircut',  'TRJ Kids',             'Hair Cut, Wash, Liquid, Vitamin, Styling', 50000,  false, false),
  ('Combo Deals', 'TRJ Premium Cut',       'Hair Cut, Wash, Scalp, Mask, Hair Cream, Vitamin, Styling, Men''s Grooming', 125000, false, false),
  ('Combo Deals', 'TRJ Premium Cut Super', 'Hair Cut, Wash, Scalp, Mask, Hair Cream, Hair Color (One Tone), Styling, Men''s Grooming', 175000, false, false),
  ('Treatment', 'Cooling Creambath',   'Creambath, Hair Moisturizing, Vitamin',    70000,  false, false),
  ('Treatment', 'Hair Color Basic',    'Creambath, Hair Moisturizing, Vitamin',    80000,  false, false),
  ('Treatment', 'Hair Coloring',       'Bleaching & Warna (harga 250.000 - 300.000, sesuaikan saat transaksi)', 250000, true, false),
  ('Treatment', 'Perm Hair',           null,                                       200000, false, false),
  ('Treatment', 'Perm Hair 2',         null,                                       350000, false, false),
  ('Treatment', 'Smoothing',           null,                                       250000, false, false),
  ('Additional Services', 'Add-on TRJ Cut',       'Layanan tambahan untuk TRJ Cut',       30000, false, true),
  ('Additional Services', 'Add-on TRJ Gentleman', 'Layanan tambahan untuk TRJ Gentleman', 30000, false, true),
  ('Additional Services', 'Add-on TRJ Kids',      'Layanan tambahan untuk TRJ Kids',      30000, false, true)
) as s(cat, name, description, price, flex, addon)
join public.service_categories c on c.name = s.cat;

-- Contoh fasilitas kamar (Super Admin dapat menambah/ubah)
insert into public.facilities (name) values
  ('Kasur'), ('Lemari'), ('Meja'), ('AC'), ('Kamar Mandi Dalam'), ('WiFi');


-- =====================================================================
-- BOOTSTRAP SUPER ADMIN (jalankan SETELAH membuat user di Authentication > Users)
-- Ganti email di bawah dengan email user tersebut, lalu hapus tanda komentar.
-- =====================================================================
-- insert into public.profiles (id, full_name, role)
-- select id, 'Nama Pemilik', 'super_admin'
-- from auth.users where email = 'email-pemilik@contoh.com';
