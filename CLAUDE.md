# Alkhaa Group — Sistem Pembukuan Kost + Barbershop

Website pembukuan untuk dua usaha milik satu klien: **Kost** (10 kamar, bisa bertambah) dan **Barbershop** (TRJ Barbershop). Dibuat sebagai website responsif dan PWA (bisa dipasang di layar HP), bukan aplikasi app store.

Dokumen pendukung (baca sebelum mengerjakan fitur):
- `docs/kebutuhan.md` — kebutuhan lengkap dan hak akses per role
- `supabase/schema.sql` — skema database, trigger, RLS, fungsi booking (sumber kebenaran struktur data)
- `docs/rencana-build.md` — urutan tahap pengerjaan; kerjakan per tahap

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- Supabase: PostgreSQL, Auth, Storage (paket `@supabase/supabase-js` dan `@supabase/ssr`)
- Deploy: Vercel

## Role dan hak akses

Tiga role, disimpan di `profiles.role`:

| Role | Cakupan |
|---|---|
| `super_admin` | Pemilik. Memantau dan mengatur semuanya: data master, akun, bagi hasil, laporan, stok, log aktivitas |
| `kasir_barber` | Input transaksi cukur, lihat transaksi hari ini, kelola booking, pengeluaran barber, foto barber |
| `admin_kost` | Kelola penghuni, tagihan, pembayaran, dokumen dan foto kost, pengeluaran kost |

Hak akses ditegakkan di database lewat RLS. UI hanya menyembunyikan menu; jangan mengandalkan UI sebagai pengaman.

## Aturan wajib

1. **Jangan melemahkan RLS.** Jangan menonaktifkan RLS dan jangan menambah policy yang lebih longgar tanpa persetujuan.
2. **`SUPABASE_SECRET_KEY` hanya dipakai di server** (Route Handler / Server Action), tidak pernah di komponen client, tidak pernah diawali `NEXT_PUBLIC_`, tidak pernah di-commit.
3. **Pembuatan akun** dilakukan Super Admin lewat server: `supabase.auth.admin.createUser(...)`, lalu insert ke `profiles`. Pendaftaran publik dimatikan.
4. **Transaksi barber:** insert `barber_transactions` dulu, lalu `transaction_items`. Jangan hitung komisi, total, atau kunci harga di client. Trigger database yang menghitung `commission_amount`, `total`, dan memaksa harga sesuai katalog (kecuali `is_flexible_price`). Kasir tidak bisa edit atau hapus transaksi; koreksi dilakukan Super Admin.
5. **Daftar tukang cukur untuk kasir** diambil dari view `barbers_pick` (tanpa kolom komisi). Tabel `barbers` hanya untuk Super Admin.
6. **Booking publik (tanpa login):** pelanggan tidak boleh membaca atau menulis tabel langsung. Pakai hanya:
   - RPC `create_booking`, `booked_slots`, `booking_config`. `create_booking` hanya lewat Server Action `/booking` (cek Turnstile, hash IP, lalu panggil dengan secret key di server); anon tidak punya hak execute sejak migration `20261211`
   - view `public_services`, `public_service_categories`, `public_barbers`
7. **Status tagihan kost, status kamar, stok** diubah oleh trigger. Jangan update `rent_invoices.status`, `rooms.status` (saat penghuni masuk/keluar), atau `stock_items.quantity` manual dari aplikasi. Catat lewat `rent_payments`, `tenants`, `stock_movements`.
8. **Laporan** memakai view `v_monthly_summary`, `v_barber_daily`, `v_rent_invoices`, `v_low_stock` (security invoker, mengikuti RLS). Export PDF dan Excel dibuat di server.
9. **Storage:** bucket `media` privat (KTP, perjanjian, bukti bayar, nota) — akses lewat signed URL. Bucket `gallery` publik (foto kost, kamar, barber). Simpan **path** file di database, bukan URL.
10. **Perubahan skema** harus ikut memperbarui `supabase/schema.sql` (atau dibuat sebagai migration terpisah bila sudah ada data produksi). Setelah skema berubah, regenerasi tipe.

## Catatan modul

- **Pelanggan barber (CRM):** nomor HP dinormalkan dan persetujuan/opt-out diatur trigger `prepare_customer`; jeda 14 hari dan persetujuan pengingat dikunci `guard_customer_reminder`. Statistik dan riwayat untuk kasir lewat `customer_list` / `customer_visits` / `customer_segment_counts` (RLS transaksi kasir tetap hari ini saja). Jangan mencetak nomor HP penuh ke log. Kebijakan: `docs/kebijakan-data-pelanggan.md`

## Konvensi

- Bahasa antarmuka: **Indonesia**. Kode, nama variabel, dan komentar kode: Inggris.
- Zona waktu: `Asia/Jakarta`. Mata uang: Rupiah, format `Rp 60.000` (`Intl.NumberFormat('id-ID')`). Simpan angka sebagai `numeric`, bukan string berformat.
- Mobile-first. Halaman kasir dipakai di HP atau tablet: tombol besar, input minim.
- Validasi input di client dan server (Zod disarankan). Tampilkan pesan error dalam Bahasa Indonesia.
- Komponen server secara default; `"use client"` hanya bila perlu interaksi.
- Setiap halaman punya state loading, kosong, dan error.
- Jangan menambah dependency besar tanpa alasan; sebutkan alasannya saat menambah.

## Environment

File `.env.local` (jangan di-commit):

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
MIDTRANS_SERVER_KEY=
MIDTRANS_IS_PRODUCTION=
MIDTRANS_SIGNATURE_SECRET_KEY=
MIDTRANS_SIGNATURE_SECRET_KEY_OLD=
```

`TURNSTILE_*` dipakai halaman `/booking` (dibaca di server). Lokal: kunci uji Cloudflare (lihat `scripts/e2e/README.md`); produksi: kunci asli di Vercel. `TURNSTILE_SECRET_KEY` hanya di server, sama seperti `SUPABASE_SECRET_KEY`.

`MIDTRANS_*` dipakai QRIS Midtrans di kasir barber (`src/lib/midtrans.ts`, `import "server-only"`). Semua kunci hanya di server; jangan dicetak ke log. `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` tidak dipakai. `MIDTRANS_SIGNATURE_SECRET_KEY_OLD` hanya diisi selama rotasi kunci. Langkah go-live: `docs/rencana-build.md`.

## Perintah

```bash
npm run dev      # jalankan lokal
npm run build    # cek build produksi
npm run lint     # lint
npx supabase gen types typescript --project-id ibyqontlvrbywzqczbyd > src/types/database.ts
```

## Struktur folder yang disarankan

```
src/
  app/
    (auth)/login/
    (app)/                 # area login, dijaga middleware per role
      dashboard/
      barber/              # kasir, transaksi, booking, layanan, tukang cukur
      kost/                # kamar, penghuni, tagihan, pembayaran
      keuangan/            # pengeluaran, laporan
      pengaturan/          # master data, akun (super admin)
    booking/               # halaman publik tanpa login
    api/                   # route handler (export, kelola akun)
  lib/supabase/            # client browser, client server, client admin (server only)
  lib/format.ts            # format rupiah, tanggal
  types/database.ts        # hasil gen types
supabase/schema.sql
docs/
```

## Cara bekerja

- Kerjakan satu tahap di `docs/rencana-build.md` sampai selesai dan terverifikasi sebelum pindah tahap.
- Sebelum mengubah perilaku yang menyentuh uang (komisi, total, tagihan), jelaskan dulu rencananya.
- Jika kebutuhan di `docs/kebutuhan.md` ambigu atau bertentangan dengan permintaan baru, tanyakan dulu.
- Setelah selesai tiap tahap, jalankan `npm run build` dan `npm run lint`, dan uji alurnya sebagai tiap role yang relevan.
