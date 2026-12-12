# Rencana Build — Alkhaa Group

Kerjakan berurutan. Setiap tahap punya kriteria selesai; jangan lanjut sebelum terpenuhi. Acuan: `docs/kebutuhan.md`, `supabase/schema.sql`, `CLAUDE.md`.

## Tahap 0 — Fondasi

- [ ] Proyek Next.js + TypeScript + Tailwind, repo git, `.gitignore` memuat `.env.local`
- [ ] Install `@supabase/supabase-js`, `@supabase/ssr`, Zod
- [ ] Helper Supabase: client browser, client server (cookie), client admin (server only)
- [ ] Generate `src/types/database.ts`
- [ ] Layout dasar, navigasi, `lib/format.ts` (rupiah, tanggal WIB)

**Selesai bila:** `npm run build` lolos dan halaman awal tampil.

## Tahap 1 — Login dan role

- [ ] Halaman login (email + password), logout
- [ ] Middleware: belum login diarahkan ke `/login`; akses menu dibatasi sesuai role
- [ ] Setelah login, arahkan sesuai role (super admin → dashboard, kasir → kasir, admin kost → kost)
- [ ] Akun nonaktif (`is_active = false`) tidak bisa masuk
- [ ] Halaman akun (Super Admin): buat akun baru, ubah role, nonaktifkan, reset password

**Selesai bila:** tiga akun uji (satu per role) hanya bisa membuka menu miliknya, dan membuka URL menu lain ditolak.

## Tahap 2 — Data master (Super Admin)

- [ ] Metode pembayaran, kategori pengeluaran
- [ ] Tipe kamar, fasilitas, kamar (harga per bulan atau per tahun, fasilitas per kamar, foto)
- [ ] Kategori layanan, layanan (harga, fleksibel, add-on, aktif)
- [ ] Tukang cukur (foto, jenis bagi hasil, nilai, pengaturan per kategori)
- [ ] Stok bahan: item, pergerakan masuk/keluar/koreksi, peringatan stok menipis
- [ ] Pengaturan booking (jam buka, durasi slot, batas hari)

**Selesai bila:** semua data master bisa ditambah, diubah, dan dinonaktifkan, dan data awal dari `schema.sql` tampil benar.

## Tahap 3 — Kasir barber

- [ ] Halaman kasir: pilih tukang cukur, tap layanan, tambah add-on, qty, ubah harga untuk layanan fleksibel, pilih metode bayar, simpan
- [ ] Daftar transaksi hari ini dan rekap harian
- [ ] Daftar booking: konfirmasi, tolak, selesai; booking selesai bisa dijadikan transaksi
- [ ] Pengeluaran barber (dengan foto nota)
- [ ] Upload foto barber

**Selesai bila:** transaksi tersimpan dengan total dan komisi yang benar (uji persen, nominal per layanan, gaji tetap, dan override per kategori), dan kasir tidak bisa mengedit atau menghapusnya.

## Tahap 4 — Kost

- [x] Penghuni: pilih kamar, tanggal mulai dan selesai, deposit, catatan (Bagian A: denah `/kost`, tambah/ubah/akhiri penghuni)
- [x] Dokumen dan foto penghuni (bucket `media`, signed URL) (Bagian A: `media/kost/docs/{tenantId}/`, hapus hanya Super Admin)
- [x] Tagihan: buat bulanan atau tahunan sesuai periode sewa kamar (Bagian B: RPC `generate_rent_invoices`, jatuh tempo di Pengaturan, Tagihan Kost)
- [x] Pembayaran: tanggal, jumlah, metode, bukti; status tagihan berubah otomatis
- [x] Penanda telat (`v_rent_invoices.is_overdue`) dan tautan pengingat WhatsApp (`wa.me`)
- [x] Kontrak yang akan berakhir, riwayat penghuni lama
- [x] Pengeluaran kost, foto kost dan kamar

**Selesai bila:** penghuni masuk membuat kamar `terisi`, penghuni selesai membuat kamar `kosong`, dan pembayaran sebagian atau penuh mengubah status tagihan dengan benar.

## Tahap 5 — Dashboard dan laporan

- [x] Dashboard Super Admin: pemasukan, pengeluaran, laba per usaha dan gabungan, kamar terisi/kosong, tagihan belum lunas, stok menipis, grafik bulanan (`/dashboard`, data dari `v_monthly_summary`, `v_low_stock`, `v_rent_invoices`)
- [x] Dashboard terbatas untuk kasir (ringkasan harian tanpa komisi) dan admin kost (kamar, tagihan, kontrak); `/dashboard` menampilkan bagian sesuai role
- [x] Laporan harian, bulanan, tahunan; laporan komisi tukang cukur; laporan tagihan kost; laba rugi (`/laporan`, Super Admin; periode bulan ini, bulan lalu, pilih bulan, rentang kustom sampai 366 hari; fungsi `report_*` dari migration `20261209`)
- [x] Export PDF dan Excel (di server): `/api/laporan/excel`, `/api/laporan/pdf`, slip gaji `/api/laporan/slip` (write-excel-file, jspdf, jspdf-autotable)
- [x] Halaman log aktivitas (Super Admin): `/pengaturan/log-aktivitas`; log hanya bisa dibaca, tidak bisa diubah atau dihapus (migration `20261209`)

**Selesai bila:** angka dashboard cocok dengan hitungan manual dari data uji, dan file PDF/Excel terbuka dengan benar.

## Tahap 6 — Booking publik

- [x] Halaman `/booking` tanpa login: pilih layanan, tukang cukur (opsional), tanggal, jam, isi nama dan nomor WhatsApp
- [x] Jam terisi ditampilkan lewat `booked_slots`; pengiriman lewat `create_booking`. Migration `20261211_booking_public.sql`: kapasitas per jam = jumlah tukang cukur aktif, `booked_slots` mengembalikan jam penuh, jam harus sesuai grid slot
- [x] Halaman sukses dan pesan error ramah (jam penuh, di luar jam buka, batas booking)
- [x] Perlindungan spam tambahan (misalnya Cloudflare Turnstile) dan rate limit di sisi server: Turnstile diverifikasi di Server Action, maksimal 5 booking per jam per IP (hash HMAC di `booking_attempts`), batas 3 booking aktif per nomor tetap. Anon tidak lagi punya hak execute `create_booking`. Env: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (produksi: kunci asli di Vercel)

**Selesai bila:** pelanggan tanpa akun bisa booking, booking muncul di daftar kasir, dan akses langsung ke tabel `bookings` dari klien anonim ditolak.

## Tambahan — QRIS Midtrans di kasir barber

Pembayaran QRIS dinamis lewat Midtrans Core API. QRIS biasa dengan foto bukti tetap ada sebagai cadangan.

- [x] Migration `20261212_midtrans_qris.sql`: kolom `payment_methods.gateway`, metode "QRIS (Midtrans)", tabel `midtrans_payments` (ditulis hanya oleh server dengan secret key; kasir membaca baris sendiri, Super Admin semua), fungsi `midtrans_apply_status` (idempoten, settlement final, nominal harus sama) dan `midtrans_link_transaction`, `create_barber_transaction` menerima `p_midtrans_order_id`
- [x] Migration `20261213_midtrans_booking_guard.sql`: trigger `guard_rent_payment_method` menolak metode ber-gateway di `rent_payments`; kolom `midtrans_payments.booking_id` (booking dipilih saat QR dibuat, dipakai saat finalize, tidak diambil dari client)
- [x] Server: `src/lib/midtrans.ts` (charge, status, cancel/expire, verifikasi signature), Server Action `qris-actions.ts` (total dihitung dari katalog di server, maksimal 3 QRIS pending per kasir), webhook `/api/midtrans/notification` (signature, status ditanya ulang ke Midtrans, 200 untuk notifikasi sah termasuk duplikat), gambar QR lewat `/api/midtrans/qr/[orderId]`
- [x] UI kasir: panel QR dengan hitung mundur, polling 3 detik, batal, daftar "QRIS Midtrans yang perlu diselesaikan"
- [x] Uji `scripts/e2e/tests/midtrans.mjs` terhadap stub lokal
- [x] Uji terhadap sandbox Midtrans asli (5 Des 2026): charge, gambar QR, status, batal, expire, order tak dikenal; lalu lewat UI kasir: QR asli, hitung mundur dari `expiry_time` Midtrans (15 menit), bayar di simulator sandbox, polling menangkap settlement, transaksi tersimpan; batal. Temuan: URL gambar QR (`image/png`) tidak butuh auth, jadi server key tidak lagi dikirim ke sana; kode status cancel `200`, expire `407`, tidak bisa diubah `412`, order tak dikenal `404` (semua HTTP 200); kunci salah memberi HTTP 401 `{"error":"Unauthorized"}`
- [ ] Uji notifikasi webhook sungguhan dari Midtrans: perlu URL publik (deploy preview) dan `MIDTRANS_SIGNATURE_SECRET_KEY`. Signature di respons status sandbox tidak dihitung dengan server key, sesuai dokumen (Signature Secret Key)

**Environment** (server saja, jangan di-commit, jangan dicetak ke log):

| Variabel | Isi |
|---|---|
| `MIDTRANS_SERVER_KEY` | Server key Midtrans. Kosong: metode "QRIS (Midtrans)" disembunyikan dari kasir |
| `MIDTRANS_IS_PRODUCTION` | `false` untuk sandbox, `true` hanya dengan kunci production |
| `MIDTRANS_SIGNATURE_SECRET_KEY` | Signature Secret Key dari dashboard Midtrans (sejak 28 Okt 2026 terpisah dari server key). Kosong: webhook menjawab 503 |
| `MIDTRANS_SIGNATURE_SECRET_KEY_OLD` | Opsional. Kunci signature lama, hanya selama rotasi; kosongkan setelah rotasi selesai |

`NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` tidak dipakai. Verifikasi signature tidak punya cadangan ke server key: hanya Signature Secret Key (dan `_OLD` selama rotasi). Setelah uji sandbox asli lolos, pastikan tetap begitu dan hapus `_OLD` bila tidak sedang rotasi.

**Langkah go-live:**

1. Uji notifikasi webhook sungguhan di sandbox (butir yang belum dicentang di atas): deploy preview, isi `MIDTRANS_SIGNATURE_SECRET_KEY`, set Payment Notification URL sandbox ke `https://<preview>/api/midtrans/notification`, bayar lewat simulator, pastikan log `midtrans notification` tanpa peringatan.
   Catatan dashboard: nilai "Signature Secret Key" juga berawalan `Mid-server-`; jangan tertukar dengan server key. Server key bernama hanya tampil sekali dan butuh izin Core API Write serta Cancel/Expire transaction Write.
2. Di akun Midtrans production: aktifkan metode QRIS (pengajuan dan persetujuan Midtrans), pastikan acquirer GoPay aktif.
3. Buat server key production dan Signature Secret Key production di dashboard (server key hanya tampil sekali; simpan langsung ke Vercel).
4. Di Vercel (Production): isi `MIDTRANS_SERVER_KEY` dan `MIDTRANS_SIGNATURE_SECRET_KEY` dengan kunci production, `MIDTRANS_IS_PRODUCTION=true`, kosongkan `MIDTRANS_SIGNATURE_SECRET_KEY_OLD`. Jangan isi `MIDTRANS_API_BASE_URL` (hanya untuk stub uji; diabaikan saat production).
5. Di dashboard production, set Payment Notification URL ke `https://<domain-produksi>/api/midtrans/notification`.
6. Deploy ulang, lalu uji satu transaksi kecil sungguhan: QR tampil, bayar, transaksi tersimpan, status di dashboard Midtrans `settlement`.
7. Pantau log Vercel beberapa hari: pesan `midtrans notification: ...` hanya memuat order_id.

## Tambahan — CRM pelanggan barbershop + pengingat WhatsApp

Migration `20261214_customers_crm.sql`. Kebijakan data: `docs/kebijakan-data-pelanggan.md`.

- [x] Tabel `customers` (nomor dinormalkan `62…` oleh trigger, unik; persetujuan dan opt-out diatur trigger), `message_templates`, `customer_reminders`; `barber_transactions.customer_id` dan `midtrans_payments.customer_id` (nullable)
- [x] `create_barber_transaction` mendapat `p_customer_id` opsional (security invoker; komisi, harga, total, syarat bukti tidak berubah). QRIS: pelanggan disimpan saat charge dan dipakai saat finalize
- [x] RLS: kasir dan Super Admin baca/tambah/ubah pelanggan dan catat pengingat; hapus pelanggan dan tulis template hanya Super Admin; admin kost tanpa akses
- [x] Statistik: `v_customer_stats` (security_invoker). Karena RLS kasir hanya membaca transaksi hari ini, kasir memakai fungsi security definer yang memeriksa role: `customer_list`, `customer_segment_counts`, `customer_visits` (tanpa kolom komisi)
- [x] Halaman `/barber/pelanggan`: cari nama/nomor, segmen belum balik 30/45/60 hari, setia, sekali datang, ulang tahun bulan ini. Segmen hanya berisi pelanggan yang setuju dan tidak opt-out
- [x] Detail pelanggan: statistik, riwayat kunjungan, catatan, persetujuan/opt-out, riwayat pengingat; hapus hanya Super Admin
- [x] "Ingatkan via WhatsApp": pilih template, pratinjau, buka `wa.me` (teks dirender di server dari template), dicatat ke `customer_reminders`. Jeda 14 hari dan persetujuan dikunci di database
- [x] Kasir: kolom pelanggan dengan autocomplete nama/nomor dan "Tambah pelanggan baru" (nama, nomor, persetujuan); booking dicocokkan ke pelanggan lewat nomor. Nama saja tetap boleh seperti sebelumnya
- [x] Pengaturan (Super Admin): Template Pesan, ambang segmen (`crm_winback_days`, `crm_loyal_visits`). Kartu dashboard "pelanggan belum balik". Export Excel `/api/pelanggan/excel` hanya Super Admin
- [x] Nomor HP disamarkan di `activity_logs`: pelanggan (`log_customer_changes`) dan booking (`log_booking_changes`, migration `20261216`, termasuk log lama)
- [x] Kartu dashboard "Pelanggan belum balik" (Super Admin dan kasir, tidak untuk admin kost): tab "3 minggu" (21-29 hari) dan "1 bulan+" (>= 30 hari), maks 5 baris, tombol Ingatkan memakai template ajak balik; ambang 21 hari (`crm_card_min_days`) diatur di Pengaturan → Pelanggan. Fungsi `customer_winback_card` (migration `20261215`)
- [x] Uji: `scripts/e2e/tests/pelanggan-db.mjs` (database), `pelanggan.mjs` (browser), `dashboard-pelanggan.mjs` (kartu dashboard)

## Tahap 7 — PWA dan poles

- [x] Manifest, ikon, bisa dipasang di layar HP: `src/app/manifest.ts`, ikon dari `scripts/icons/glyph.svg` (`node scripts/generate-icons.mjs`; tanda "A" lime sementara, ganti bila klien punya logo), `apple-icon.png`, `appleWebApp`. Service worker `public/sw.js` hanya menyimpan `offline.html` dan ikon; halaman dan data tidak pernah di-cache dan tidak ada permintaan yang diulang otomatis (`experimental.useOffline` sengaja tidak dipakai karena mengulang Server Action, berisiko transaksi ganda). Banner "Tidak ada koneksi" saat perangkat offline. Ruang aman (safe area) untuk bar bawah di iPhone
- [x] Tampilan responsif di HP, tablet, dan desktop: audit otomatis semua halaman per role di 390, 768, 1280 px (tanpa geser horizontal, target sentuh minimal 44 px), uji `scripts/e2e/tests/tampilan.mjs`
- [x] State loading, kosong, dan error di semua halaman: `loading.tsx` dan `error.tsx` grup `(app)`, error boundary `/login` dan `/booking`, `not-found.tsx`, `global-error.tsx`; state kosong lewat komponen bersama (`EmptyState`)
- [x] Salin teks Bahasa Indonesia diperiksa ("Reset password" menjadi "Ganti password", "Reset" filter menjadi "Hapus filter"); uji `tampilan` menolak kata Inggris umum di UI
- [ ] Coba pasang di HP sungguhan setelah deploy (butuh HTTPS): Android Chrome "Instal aplikasi", iPhone Safari "Tambahkan ke Layar Utama"; cek kasir dengan satu tangan

**Selesai bila:** aplikasi bisa dipasang di HP dan semua alur utama nyaman dipakai satu tangan.

## Tahap 8 — Uji dan rilis

- [ ] Uji RLS per role (lihat daftar di bawah)
- [ ] Deploy ke Vercel, isi environment variable, matikan pendaftaran publik di Supabase Auth
- [ ] Aktifkan backup di Supabase
- [ ] Demo ke klien, catat revisi

### Daftar uji RLS

- Kasir tidak bisa membaca tabel `barbers`, `tenants`, `rent_invoices`, `stock_items`, `activity_logs`
- Kasir tidak bisa mengubah atau menghapus `barber_transactions` dan `transaction_items`
- Kasir hanya melihat transaksi hari ini
- Kasir hanya bisa mencatat pengeluaran `barber`; admin kost hanya `kost`
- Admin kost tidak bisa membaca transaksi barber
- Admin kost tidak bisa mengubah atau menghapus `rent_payments`
- Klien anonim hanya bisa memakai RPC booking dan view `public_*`
- Akun nonaktif tidak bisa membaca data apa pun
- Fungsi `report_*` ditolak (42501) untuk kasir, admin kost, dan anonim; `/laporan` dan `/api/laporan/*` ditolak selain Super Admin
- `activity_logs` tidak bisa ditambah, diubah, atau dihapus lewat API oleh role mana pun (termasuk Super Admin)

### Tugas wajib sebelum rilis

- [x] Koreksi transaksi oleh Super Admin (hapus transaksi dengan konfirmasi dan tercatat di log aktivitas; ubah qty/harga item). Migration `20261210_corrections.sql`: fungsi `correct_delete_transaction` dan `correct_update_transaction_item`, alasan wajib, tercatat di tabel `corrections` (before/after). Harga item mengikuti katalog saat ini (kecuali layanan fleksibel) dan komisi dihitung ulang dengan aturan bagi hasil saat ini; trigger komisi tidak diubah. Booking dari transaksi yang dihapus kembali `dikonfirmasi`
- [x] Koreksi pengeluaran oleh Super Admin (ubah atau hapus pengeluaran dengan konfirmasi, tercatat di log aktivitas). Fungsi `correct_update_expense` dan `correct_delete_expense`
- [x] Koreksi tagihan dan pembayaran kost oleh Super Admin, sebagian: hapus pembayaran salah catat (`correct_delete_rent_payment`), batalkan tagihan (`correct_cancel_rent_invoice`, tagihan tetap tersimpan dan tidak dibuat ulang) dan hapus tagihan (`correct_delete_rent_invoice`), keduanya hanya untuk tagihan tanpa pembayaran. **Belum dikerjakan:** ubah nominal atau tanggal tagihan dan ubah pembayaran (sementara: hapus lalu catat ulang)
- [ ] Sisa koreksi tagihan dan pembayaran kost: ubah nominal atau tanggal tagihan, ubah pembayaran (dengan alasan, tercatat di `corrections`). Admin kost tidak punya hak ubah tagihan sejak migration `20261208`; status tagihan selalu dihitung ulang oleh trigger
- [ ] Koreksi penghuni oleh Super Admin (belum dikerjakan; tidak termasuk migration `20261210`) (ubah data penghuni yang sudah selesai, salah kamar, salah tanggal akhir; dengan konfirmasi, tercatat di log aktivitas). Trigger `guard_tenant_write` saat ini menolak pindah kamar dan pengaktifan ulang untuk semua role

### Known issue (tinjau sebelum rilis)

- ~~**Policy `media_read` terlalu luas.**~~ Selesai di migration `20261207_media_prefix_tenant_guard.sql`: baca dan unggah bucket `media` dibatasi per prefix (kasir `barber/`, admin kost `kost/`, Super Admin semua).
- **`transaction_items.commission_amount` terbaca kasir lewat RLS.** UI kasir tidak menampilkan komisi, tetapi kolomnya bisa dibaca lewat request manual. Tinjau: tutup dengan view tanpa kolom komisi untuk kasir atau terima sebagai risiko.
- **Foto bukti bayar dan nota yatim.** Jika kasir mengunggah bukti bayar atau foto nota lalu batal menyimpan, file di `media/barber/proofs/{userId}/` atau `media/barber/receipts/{userId}/` tertinggal (kasir tidak punya hak hapus). Perlu pembersihan berkala oleh Super Admin. Hal yang sama berlaku untuk foto bukti bayar kost di `media/kost/proofs/{userId}/`, foto nota kost, dan dokumen penghuni di `media/kost/docs/{tenantId}/` jika unggahan berhasil tetapi pencatatan `media_files` gagal (admin kost tidak punya hak hapus).

## Pengembangan lanjutan (setelah rilis)

- Pengingat WhatsApp otomatis (saat ini klik-untuk-chat manual, sengaja tanpa kirim massal)
- Samarkan nomor HP di log aktivitas `tenants` dan `barbers` (masih utuh lewat `log_changes()`; nomor pelanggan CRM dan booking sudah disamarkan)
- Deposit kost: pencatatan pengembalian
- Pengurangan stok otomatis per layanan
- Export laporan untuk kasir (rekap harian barber) dan admin kost (laporan kost). Saat ini `/laporan` dan semua endpoint export hanya untuk Super Admin; kasir dan admin kost melihat ringkasannya di dashboard masing-masing
- Tutup buku per bulan. Saat ini koreksi pada data bulan lalu tetap diizinkan, dengan dua pengaman: peringatan di dialog koreksi dan daftar "Koreksi pada periode ini" di `/laporan`, PDF, Excel, dan slip gaji. Tutup buku akan menolak koreksi pada bulan yang sudah ditutup
- Pertimbangkan guard UPDATE pada `barber_transactions` (kolom selain `total` dari trigger). Saat ini `guard_correction` menjaga DELETE transaksi serta UPDATE/DELETE item, tetapi UPDATE langsung pada baris transaksi oleh Super Admin (mis. metode bayar, nama pelanggan) belum lewat menu Koreksi
- Riwayat perubahan gaji tetap per tukang cukur. Saat ini laporan gaji dan slip memakai `commission_value` saat laporan dibuat, sehingga gaji tetap di laporan periode lalu ikut berubah bila nilainya diganti (komisi persen dan nominal tidak terpengaruh karena tersimpan per item saat transaksi)
