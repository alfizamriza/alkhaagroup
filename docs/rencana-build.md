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

## Tahap 7 — PWA dan poles

- [ ] Manifest, ikon, bisa dipasang di layar HP
- [ ] Tampilan responsif di HP, tablet, dan desktop
- [ ] State loading, kosong, dan error di semua halaman
- [ ] Salin teks Bahasa Indonesia diperiksa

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

- Pengingat WhatsApp otomatis
- Data pelanggan barber dan riwayat kunjungan
- Deposit kost: pencatatan pengembalian
- Pengurangan stok otomatis per layanan
- Export laporan untuk kasir (rekap harian barber) dan admin kost (laporan kost). Saat ini `/laporan` dan semua endpoint export hanya untuk Super Admin; kasir dan admin kost melihat ringkasannya di dashboard masing-masing
- Tutup buku per bulan. Saat ini koreksi pada data bulan lalu tetap diizinkan, dengan dua pengaman: peringatan di dialog koreksi dan daftar "Koreksi pada periode ini" di `/laporan`, PDF, Excel, dan slip gaji. Tutup buku akan menolak koreksi pada bulan yang sudah ditutup
- Pertimbangkan guard UPDATE pada `barber_transactions` (kolom selain `total` dari trigger). Saat ini `guard_correction` menjaga DELETE transaksi serta UPDATE/DELETE item, tetapi UPDATE langsung pada baris transaksi oleh Super Admin (mis. metode bayar, nama pelanggan) belum lewat menu Koreksi
- Riwayat perubahan gaji tetap per tukang cukur. Saat ini laporan gaji dan slip memakai `commission_value` saat laporan dibuat, sehingga gaji tetap di laporan periode lalu ikut berubah bila nilainya diganti (komisi persen dan nominal tidak terpengaruh karena tersimpan per item saat transaksi)
