# Dokumen Kebutuhan Sistem Alkhaa Group

Sistem Pembukuan Usaha Kost dan Barbershop

Disusun oleh: Alfi (Budak Korporat) | Versi 1.1 (Draft) | 3 Desember 2026

## 1. Ringkasan Proyek

**Alkhaa Group** adalah website pembukuan untuk dua usaha milik klien: **Kost** (10 kamar, bisa ditambah) dan **Barbershop**. Sistem digunakan untuk mencatat transaksi, mengelola data penghuni dan tukang cukur, menghitung bagi hasil, serta menghasilkan laporan keuangan.

Bentuk produk adalah **website responsif berbasis PWA**, sehingga bisa dipasang di layar HP seperti aplikasi tanpa harus masuk app store.

## 2. Tujuan

- Semua pencatatan kost dan barber tersimpan rapi di satu tempat.
- Pemilik (Super Admin) dapat memantau pemasukan, pengeluaran, dan laba kedua usaha kapan saja.
- Kasir dan admin bisa input data dengan cepat tanpa mengubah data inti.
- Laporan bisa diunduh dalam format **PDF** dan **Excel**.
- Sistem fleksibel: kamar, tipe kamar, fasilitas, katalog layanan, dan bagi hasil dapat diatur sendiri oleh Super Admin tanpa bantuan developer.

## 3. Pengguna dan Hak Akses

Ada **3 role**:

| Role | Peran | Cakupan |
| --- | --- | --- |
| Super Admin | Pemilik usaha | Memantau dan mengatur semuanya |
| Kasir Barber | Petugas kasir barbershop | Transaksi dan data harian barber |
| Admin Kost | Pengelola kost | Penghuni, tagihan, dan pembayaran kost |

### 3.1 Matriks Hak Akses

| Fitur | Super Admin | Kasir Barber | Admin Kost |
| --- | --- | --- | --- |
| Dashboard gabungan kost + barber | Ya | Tidak | Tidak |
| Dashboard barber | Ya | Ya (ringkasan harian) | Tidak |
| Dashboard kost | Ya | Tidak | Ya |
| Kelola akun dan role pengguna | Ya | Tidak | Tidak |
| Kelola data master (lihat bab 4) | Ya | Tidak | Tidak |
| Input transaksi cukur | Ya | Ya | Tidak |
| Edit/hapus transaksi cukur | Ya | Tidak | Tidak |
| Kelola penghuni dan tagihan kost | Ya | Tidak | Ya |
| Input pembayaran kost | Ya | Tidak | Ya |
| Upload dokumen dan foto kost | Ya | Tidak | Ya |
| Upload foto barber | Ya | Ya | Tidak |
| Input pengeluaran | Ya (semua) | Barber saja | Kost saja |
| Laporan dan export PDF/Excel | Semua | Rekap harian barber | Laporan kost |
| Log aktivitas | Ya | Tidak | Tidak |

Catatan: kasir dan admin **tidak dapat mengedit atau menghapus** transaksi yang sudah tersimpan. Koreksi dilakukan oleh Super Admin agar data pembukuan tetap aman.

## 4. Fitur Pengelolaan Data Master (Super Admin)

Super Admin dapat menambah, mengubah, menonaktifkan, dan mengatur data berikut tanpa bantuan developer.

### 4.1 Data Master Kost

- **Kamar:** nomor/nama kamar, tipe kamar, harga sewa (per bulan atau per tahun), status (kosong, terisi, perbaikan), foto kamar.
- **Tipe kamar:** nama tipe (misalnya Standar, AC, Premium), harga dasar, deskripsi.
- **Isi kamar / fasilitas:** daftar fasilitas (kasur, lemari, AC, kamar mandi dalam, dll.) yang bisa dipilih per kamar atau per tipe kamar.
- **Jumlah kamar fleksibel:** kamar baru bisa ditambahkan kapan saja (saat ini 10 kamar).

### 4.2 Data Master Barber

- **Katalog layanan** dengan kategori: Haircut, Combo Deals, Treatment, Additional Services.
- Tiap layanan memiliki nama, kategori, harga, deskripsi isi layanan, dan status aktif.
- **Harga fleksibel:** layanan seperti Hair Coloring (rentang 250.000 sampai 300.000) bisa diubah harganya saat transaksi.
- **Tukang cukur:** nama, kontak, foto, status aktif, dan pengaturan bagi hasil.
- **Bagi hasil:** per tukang cukur dapat diatur persentase, nominal tetap per layanan, atau gaji tetap. Opsional: persentase berbeda per kategori layanan.
- **Katalog produk** (jika ada barang yang dijual) dan stok bahan (liquid, vitamin, cat rambut, dan lainnya), diinput dan dikelola oleh Super Admin.

### 4.3 Data Master Umum

- Metode pembayaran (tunai, transfer, QRIS, dan lainnya).
- Kategori pengeluaran per usaha (listrik, air, gaji, belanja bahan, perawatan, dll.).
- Profil usaha, logo, dan foto galeri barber dan kost.

## 5. Fitur Modul Kost

1. **Data penghuni:** nama, kontak, kamar, tanggal mulai, tanggal selesai, jumlah deposit, catatan.
2. **Dokumentasi penghuni:** upload KTP, perjanjian sewa, bukti pembayaran, dan foto.
3. **Tagihan bulanan:** dibuat otomatis berdasarkan harga kamar, periode sewa (bulanan atau tahunan), dan tanggal jatuh tempo.
4. **Pembayaran:** catat tanggal, jumlah, metode pembayaran, dan bukti. Status tagihan: lunas, belum bayar, atau telat.
5. **Pengingat:** tagihan jatuh tempo dan kontrak yang akan berakhir, dengan tombol kirim pesan WhatsApp.
6. **Riwayat penghuni** lama per kamar.
7. **Pengeluaran kost:** perawatan, listrik, air, kebersihan, dan lainnya, lengkap dengan foto nota.
8. **Galeri foto kost dan kamar.**

## 6. Fitur Modul Barber

1. **Halaman kasir** dengan tampilan besar dan sederhana: pilih layanan, pilih tukang cukur, pilih metode bayar, simpan.
2. **Satu transaksi bisa berisi beberapa item** (layanan utama ditambah layanan tambahan atau add-on).
3. **Harga bisa disesuaikan** untuk layanan berharga rentang.
4. **Perhitungan komisi otomatis** sesuai pengaturan bagi hasil tukang cukur.
5. **Rekap harian** per tukang cukur dan total pemasukan.
6. **Pengeluaran barber:** belanja bahan, listrik, perawatan alat, dll.
7. **Galeri foto barbershop.**

### 6.1 Katalog Awal Barber (dari poster TRJ Barbershop)

| Kategori | Layanan | Harga |
| --- | --- | --- |
| Haircut | TRJ Cut | 60.000 |
| Haircut | TRJ Gentleman | 80.000 |
| Haircut | TRJ Kids | 50.000 |
| Combo Deals | TRJ Premium Cut | 125.000 |
| Combo Deals | TRJ Premium Cut Super | 175.000 |
| Treatment | Cooling Creambath | 70.000 |
| Treatment | Hair Color Basic | 80.000 |
| Treatment | Hair Coloring (bleaching dan warna) | 250.000 - 300.000 |
| Treatment | Perm Hair | 200.000 |
| Treatment | Perm Hair 2 | 350.000 |
| Treatment | Smoothing | 250.000 |
| Additional Services | Tambahan untuk TRJ Cut, Gentleman, Kids | 30.000 |

Data ini dimasukkan sebagai data awal, selanjutnya dikelola Super Admin.

### 6.2 Booking Pelanggan (Tanpa Login)

- Halaman booking publik untuk pelanggan barber, **tanpa perlu login atau membuat akun**.
- Pelanggan memilih layanan, tukang cukur (opsional), tanggal, dan jam, lalu mengisi nama dan nomor WhatsApp.
- Kasir Barber dan Super Admin melihat daftar booking, lalu dapat mengonfirmasi, menolak, atau menandai selesai.
- Booking yang selesai bisa langsung dijadikan transaksi kasir.
- Jam buka dan slot booking diatur oleh Super Admin.
- Perlindungan dari spam, misalnya CAPTCHA dan batas booking per nomor.

## 7. Keuangan dan Laporan

- Pencatatan **pemasukan dan pengeluaran** terpisah per usaha (kost dan barber).
- **Dashboard Super Admin:** total pemasukan, pengeluaran, dan laba per usaha dan gabungan, kamar terisi dan kosong, tagihan belum lunas, serta grafik bulanan.
- **Laporan:** harian, bulanan, dan tahunan; laporan bagi hasil tukang cukur; laporan tagihan kost; laporan laba rugi.
- **Export:** PDF dan Excel.

## 8. Kebutuhan Non-Fungsional

- Responsif dan nyaman dipakai di HP, tablet, dan komputer.
- Dapat dipasang sebagai PWA di layar utama HP.
- Login aman dengan pembatasan akses sesuai role (role-based access).
- Log aktivitas: siapa mengubah apa dan kapan.
- Backup data berkala.
- Foto dan dokumen disimpan aman dan hanya dapat diakses pengguna yang berhak.
- Bahasa antarmuka: Indonesia.

## 9. Rancangan Teknologi

| Bagian | Pilihan |
| --- | --- |
| Frontend | Next.js (React) dan Tailwind CSS |
| Backend, database, auth | Supabase (PostgreSQL) |
| Penyimpanan foto dan dokumen | Supabase Storage |
| Hosting | Vercel |
| Export | Library PDF dan Excel di sisi server |

## 10. Rancangan Tabel Database (Draft)

| Tabel | Isi utama |
| --- | --- |
| users / profiles | nama, email, role |
| room\_types | nama tipe, harga dasar, deskripsi |
| facilities | nama fasilitas |
| rooms | nomor, tipe, harga, status, foto |
| room\_facilities | relasi kamar dan fasilitas |
| tenants | data penghuni, kamar, tanggal mulai dan selesai, deposit |
| rent\_invoices | penghuni, periode, jumlah, jatuh tempo, status |
| payments | tagihan, tanggal, jumlah, metode, bukti |
| service\_categories | kategori layanan barber |
| services | nama, kategori, harga, harga fleksibel (ya/tidak) |
| barbers | nama, kontak, foto, tipe dan nilai bagi hasil |
| barber\_transactions | tanggal, kasir, tukang cukur, metode bayar, total |
| transaction\_items | item layanan per transaksi, harga, komisi |
| payment\_methods | daftar metode pembayaran |
| expense\_categories | kategori pengeluaran per usaha |
| expenses | usaha, kategori, jumlah, tanggal, bukti nota |
| documents / photos | file terkait penghuni, kamar, atau barber |
| activity\_logs | riwayat perubahan data |

## 11. Tahapan Pengerjaan

| Tahap | Isi |
| --- | --- |
| 1. Finalisasi kebutuhan | Dokumen ini direvisi bersama klien |
| 2. Desain | Skema database dan wireframe halaman |
| 3. MVP | Login dan role, data master, transaksi barber, penghuni dan tagihan kost, pengeluaran |
| 4. Laporan | Dashboard, laporan, export PDF dan Excel |
| 5. Uji coba | Demo ke klien dan revisi |
| 6. Rilis | Deploy dan serah terima |
| 7. Pengembangan lanjutan | Pengingat WhatsApp, data pelanggan |

Target penyelesaian: secepatnya (jadwal rinci disepakati setelah dokumen ini disetujui).

## 12. Hasil Konfirmasi Klien

1. Layanan tambahan 30.000: berupa add-on yang ditambahkan ke transaksi utama.
2. Tipe kamar dan harga kamar: diinput langsung oleh Super Admin (harga per bulan atau per tahun).
3. Daftar fasilitas kamar: diinput oleh Super Admin.
4. Pola bagi hasil tukang cukur: diatur dan diinput oleh Super Admin.
5. Stok bahan (liquid, vitamin, cat rambut): diinput oleh Super Admin.
6. Booking pelanggan barber: dibuat, tanpa login pelanggan (lihat bab 6.2).
7. Jumlah akun: cukup 1 di awal, Super Admin dapat menambah akun lagi.
8. Anggaran dan jadwal final: target secepatnya; nominal anggaran dan tanggal rinci belum ditentukan.
