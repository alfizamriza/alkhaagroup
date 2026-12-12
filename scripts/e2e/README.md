# Uji E2E dan RLS

Uji regresi untuk Tahap 1 sampai 6 dan koreksi Super Admin. Uji ini menjalankan aplikasi sungguhan di browser (playwright-core dengan Edge atau Chrome yang sudah terpasang). Uji juga memeriksa RLS langsung ke Supabase dengan akun tiap role.

```bash
npm run build        # sekali, bila kode berubah
npm run test:e2e     # semua uji
npm run test:e2e -- kasir laporan   # hanya uji tertentu
```

Bila tidak ada aplikasi yang menjawab di `E2E_BASE_URL` (localhost), runner menjalankan `next start` sendiri dan mematikannya di akhir.

## Isi folder

| Berkas | Isi |
|---|---|
| `run-all.mjs` | Runner: pembersihan, snapshot sebelum, uji, pembersihan, snapshot sesudah |
| `lib.mjs` | Pembacaan env, `check()`, client Supabase, browser, snapshot |
| `cleanup.mjs` | Menghapus semua data uji dan menonaktifkan akun uji (bisa dijalankan sendiri) |
| `tests/auth.mjs` | Tahap 1: login, menu per role, akun (buat, ubah role, reset password, nonaktif), redirect `next`, logout |
| `tests/master.mjs` | Tahap 2A: data master, penolakan halaman pengaturan, RLS dasar (`rls-checks.mjs`) |
| `tests/master-b.mjs` | Tahap 2B: layanan, tukang cukur dan bagi hasil, stok, pengaturan booking |
| `tests/kasir.mjs` | Tahap 3A: transaksi kasir, komisi dari trigger, harga terkunci, bukti bayar |
| `tests/barber-b.mjs` | Tahap 3B: booking publik dan status, pengeluaran barber, galeri |
| `tests/kost-a.mjs` | Tahap 4A: denah kamar, penghuni, dokumen penghuni |
| `tests/kost-b.mjs` | Tahap 4B: tagihan, pembayaran, pengeluaran kost, galeri kost |
| `tests/laporan.mjs` | Tahap 5: dashboard, laporan, export Excel dan PDF, slip gaji, log aktivitas, `report_*` ditolak untuk role lain |
| `tests/koreksi.mjs` | Koreksi Super Admin: ubah item dan hapus transaksi, hapus pembayaran, batalkan dan hapus tagihan, ubah dan hapus pengeluaran, `guard_correction` menolak perubahan langsung, tabel `corrections`, laporan/PDF/Excel/slip, penolakan kasir, admin kost, dan anonim |
| `tests/booking.mjs` | Tahap 6: halaman `/booking` tanpa login, Turnstile, validasi, jam direbut, kapasitas per jam, batas per IP, anon tidak bisa `create_booking` atau membaca `bookings`, booking muncul di daftar kasir |
| `tests/midtrans.mjs` | QRIS Midtrans terhadap stub: signature webhook, duplikat, nominal tidak cocok, settlement tidak turun, finalize sekali (juga paralel), order orang lain ditolak, RLS `midtrans_payments`, guard `rent_payments`, hitung mundur, booking tetap tertaut setelah QR dibuka ulang, batas 3 pending, batal, kedaluwarsa, Midtrans mati |
| `tests/tampilan.mjs` | Tahap 7: file PWA tanpa login, manifest, service worker, bisa dipasang (Chrome), halaman dan banner offline, cache tanpa data; audit semua halaman per role di 390/768/1280 px (geser horizontal, target sentuh 44 px, kata Inggris). Tidak membuat data |
| `tests/pelanggan-db.mjs` | CRM di tingkat database: normalisasi nomor (08xx/+62/62), unik, persetujuan dan opt-out, RLS (kasir tanpa hapus, admin kost dan anon ditolak), segmen dan hari terakhir, jeda 14 hari, transaksi lama tanpa `customer_id`, nomor disamarkan di log (pelanggan dan booking) |
| `tests/pelanggan.mjs` | CRM di browser: kasir tambah/pilih pelanggan (tunai dan QRIS stub), nama saja tetap jalan, daftar dan detail, pengingat `wa.me` (dicegat, tidak keluar), jeda 14 hari, opt-out, template dan ambang Super Admin, export, kartu dashboard, admin kost ditolak |
| `tests/dashboard-pelanggan.mjs` | Kartu dashboard "Pelanggan belum balik": rentang 21-29 dan >= 30 hari, opt-out/tanpa izin/tanpa kunjungan dikecualikan, jeda 14 hari tampil nonaktif, satu klik Ingatkan = satu pengingat, admin kost tanpa kartu dan ditolak fungsi |
| `midtrans-stub.mjs` | Pengganti lokal Midtrans Core API (port 3126) untuk `tests/midtrans.mjs`; tidak memakai kunci asli |

Screenshot dan unduhan disimpan di `scripts/e2e/.out/` (diabaikan git).

## Konfigurasi: `.env.test`

Salin `.env.test.example` menjadi `.env.test` di root project, lalu isi nilainya. Berkas ini diabaikan git. Jangan menulis password atau key di berkas lain di folder ini.

| Variabel | Keterangan |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Supabase yang diuji |
| `SUPABASE_SECRET_KEY` | Hanya untuk `cleanup.mjs`. Lihat bagian "Secret key" di bawah |
| `E2E_BASE_URL` | Alamat aplikasi, default `http://localhost:3125` |
| `E2E_SA_EMAIL`, `E2E_SA_PASSWORD` | Akun Super Admin yang menjalankan uji |
| `E2E_KASIR_*`, `E2E_KOST_*` | Akun uji "Uji Kasir" dan "Uji Admin Kost" |
| `E2E_BROWSER_CHANNEL` | `msedge` (default) atau `chrome` |
| `E2E_HEADLESS=false` | Tampilkan jendela browser |
| `E2E_TURNSTILE=real` | Jangan pakai kunci uji Turnstile saat runner menjalankan `next start` (lihat di bawah) |

Aplikasi yang diuji memakai `.env.local` saat `npm run build` dan `next start`. Pastikan `.env.local` dan `.env.test` menunjuk project Supabase yang sama.

**Turnstile.** Saat runner menjalankan `next start` sendiri, ia memasang kunci uji Cloudflare (`TURNSTILE_SITE_KEY=1x00000000000000000000AA`, `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`) yang selalu lolos, menimpa nilai di `.env.local`. Bila aplikasi sudah berjalan sebelum uji (misalnya `npm run dev`), uji `booking` memakai kunci milik aplikasi itu dan bisa gagal bila kuncinya asli.

**Midtrans.** Runner juga memasang `MIDTRANS_SERVER_KEY` dan `MIDTRANS_SIGNATURE_SECRET_KEY` palsu, `MIDTRANS_IS_PRODUCTION=false`, dan `MIDTRANS_API_BASE_URL=http://127.0.0.1:3126` saat menjalankan `next start`, sehingga aplikasi bicara dengan `midtrans-stub.mjs` (dijalankan oleh `tests/midtrans.mjs`), bukan dengan Midtrans. Bila aplikasi sudah berjalan sebelum uji, uji `midtrans` gagal kecuali aplikasi itu dijalankan dengan env yang sama. Port 3126 harus kosong.

## Aturan data uji

- Semua data uji memakai awalan `UJI` (nama tukang cukur, layanan, booking, kamar `UJ..` dengan deskripsi `UJI`, metode bayar, dan sebagainya), atau dibuat oleh akun uji.
- Runner menjalankan `cleanup.mjs` sebelum semua uji, lalu setelah setiap uji (juga bila uji gagal di tengah). Nilai `app_settings` dikembalikan ke nilai sebelum uji.
- Snapshot jumlah baris dan baris penting (profil, tukang cukur, layanan, metode bayar, kamar, pengaturan) diambil sebelum dan sesudah tiap uji. Hasilnya harus identik. Bila berbeda, uji dinyatakan gagal.
- Baris `activity_logs` dari data uji tetap ada. Log memang hanya bisa ditambah, tidak bisa diubah atau dihapus.
- Akun uji diaktifkan oleh uji lewat halaman Akun, lalu dinonaktifkan lagi di akhir. Akun uji tidak pernah dihapus.
- `kost-b` dan `laporan` berhenti (ABORT) bila ada penghuni aktif asli. Pembuatan tagihan menyentuh semua penghuni aktif, jadi uji tidak dijalankan agar data asli tidak berubah. Jalankan dua uji ini di project staging bila sudah ada penghuni sungguhan.

## Secret key

`SUPABASE_SECRET_KEY` (service role) hanya dipakai di `cleanup.mjs`, untuk dua hal:

1. Menghapus data uji, termasuk yang tidak boleh dihapus lewat aplikasi (misalnya transaksi barber setelah trigger `guard_correction` ada).
2. Mengembalikan akun uji ke nonaktif dengan role semula.

Trigger `guard_correction` (migration `20261210`) membebaskan `current_user = service_role` **hanya** agar pembersihan data uji bisa menghapus transaksi, item, pembayaran, tagihan, pengeluaran, dan baris `corrections` berawalan `UJI`. Pengecualian ini tidak berlaku untuk pengguna aplikasi, termasuk Super Admin: semua login memakai role `authenticated`, sehingga perubahan tetap harus lewat fungsi `correct_*` dengan alasan. SQL Editor (`postgres`) juga tidak dibebaskan; untuk perbaikan manual pakai `begin; set local app.correction = 'on'; ...; commit;`.

Perilaku aplikasi dan RLS selalu diuji dengan publishable key dan login akun biasa. Secret key tidak pernah dipakai untuk menguji.

## Menguji project lain (staging)

1. Buat project Supabase baru.
2. Jalankan seluruh `supabase/schema.sql` sekali di SQL Editor. Berkas ini sudah memuat isi semua migration sampai yang terbaru, termasuk bucket storage dan data awal (metode bayar, kategori, layanan).
3. Buat user Super Admin lewat Authentication > Users. Jalankan perintah "Bootstrap Super Admin" di bagian bawah `schema.sql`. Matikan pendaftaran publik.
4. Salin `.env.test.example` menjadi `.env.test` dan isi dengan URL, publishable key, dan secret key project staging. Isi juga email dan password Super Admin staging, serta password baru untuk dua akun uji.
5. Isi `.env.local` dengan project yang sama, lalu `npm run build`.
6. Jalankan `npm run test:e2e`. Uji `auth` membuat akun uji bila belum ada, dengan password dari `.env.test`.

### Urutan migration

`supabase/migrations/` berisi perubahan untuk database yang dibuat dari versi `schema.sql` yang lebih lama. Project baru tidak perlu menjalankannya karena `schema.sql` sudah memuat semuanya. Untuk database lama, jalankan berurutan sesuai nama berkas, dan lewati yang sudah pernah dijalankan:

1. `20261204_gallery_select_policy.sql`
2. `20261205_kasir_transaction.sql`
3. `20261205b_kasir_transaction_role_fix.sql`
4. `20261206_booking_expense_gallery.sql`
5. `20261207_media_prefix_tenant_guard.sql`
6. `20261208_rent_invoices_payments.sql`
7. `20261209_reports.sql`
8. `20261210_corrections.sql`
9. `20261211_booking_public.sql`
10. `20261212_midtrans_qris.sql`
11. `20261213_midtrans_booking_guard.sql`
12. `20261214_customers_crm.sql`
13. `20261215_customer_winback_card.sql`
14. `20261216_mask_booking_phone_logs.sql`

Migration baru ditambahkan dengan awalan tanggal agar urutan nama sama dengan urutan jalan. Setelah skema berubah, regenerasi tipe (`src/types/database.ts`).

## Menambah uji

- Buat `tests/<nama>.mjs`, impor yang perlu dari `../lib.mjs`, dan pakai `check(nama, kondisi, info)`.
- Tambahkan namanya ke `TESTS` di `run-all.mjs`.
- Beri awalan `UJI` pada semua data yang dibuat. Bila ada jenis data baru, tambahkan penghapusannya ke `cleanup.mjs`.
