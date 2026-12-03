# Panduan Desain — Alkhaa Group

Gaya: **simpel, bersih, lengkap**. Dashboard terang dengan kartu putih berbulat besar, satu warna aksen hijau lime, tombol dan panel hitam sebagai kontras, dan penanda status berupa titik berwarna. Referensi visual ada di `docs/referensi-desain.png`. Ambil **gayanya saja** (tata letak, bentuk, warna, tipografi). Jangan menyalin nama, logo, atau isi teks dari gambar referensi.

## Prinsip

1. Satu layar, satu tujuan. Tampilkan hanya yang dibutuhkan, sisanya lewat filter atau halaman detail.
2. Informasi penting berupa **angka besar** di bagian atas halaman.
3. Warna hanya untuk makna: lime = aktif atau sorotan, hitam = aksi utama, titik berwarna = status.
4. Banyak ruang kosong, kartu bersudut sangat bulat, hampir tanpa garis dan bayangan.
5. Mobile-first. Halaman kasir dipakai di HP atau tablet, jadi target sentuh minimal 44px.

## Token desain

```css
:root {
  --bg: #ececec;          /* latar halaman */
  --surface: #ffffff;     /* kartu */
  --surface-dark: #111111;/* panel gelap, bar atas, tombol utama */
  --ink: #0f0f0f;         /* teks utama */
  --muted: #8a8a8a;       /* teks sekunder */
  --line: #ececec;        /* garis tipis, jarang dipakai */
  --accent: #c8f03c;      /* hijau lime: sorotan, kartu aktif */
  --accent-ink: #0f0f0f;  /* teks di atas lime */

  --ok: #22c55e;          /* aktif, lunas, terisi */
  --warn: #f59e0b;        /* telat, menunggu, sebagian */
  --danger: #ef4444;      /* cuti, belum bayar, perbaikan */
  --neutral: #9ca3af;     /* remote, kosong, nonaktif */

  --radius-card: 24px;
  --radius-chip: 999px;
  --radius-input: 16px;
}
```

- Tipografi: font geometris modern, misalnya **Plus Jakarta Sans** atau **Manrope** (lewat `next/font/google`). Judul halaman besar, tebal, huruf kapital. Angka statistik besar dan tipis-tegas. Teks sekunder abu-abu kecil.
- Bayangan: hampir tidak ada. Pisahkan elemen dengan warna latar dan jarak, bukan border tebal.
- Ikon: garis tipis (misalnya Lucide), ukuran konsisten.

## Komponen

**Layout utama**
- Kontainer besar bersudut bulat di atas latar abu-abu, berisi seluruh aplikasi.
- Sidebar kiri sempit berisi **ikon bulat saja**. Item aktif berlatar hitam, ikon putih. Di HP berubah menjadi bar bawah.
- Bar atas gelap berbentuk pil untuk info penting hari ini (misalnya jadwal, jam, atau ringkasan singkat), notifikasi, dan avatar pengguna.

**Kepala halaman**
- Judul besar huruf kapital, di sebelahnya tombol hitam berbentuk pil dengan ikon `+` (contoh: "Tambah Tukang Cukur").
- Di kanan: 2 sampai 3 angka statistik besar, masing-masing dengan titik berwarna dan label kecil (contoh: `10 Kamar` · `7 Terisi` · `3 Kosong`).

**Chip filter**
- Baris chip berbentuk pil: ikon cari, ikon filter, lalu pilihan (`Semua`, `Aktif`, `Telat`, dan seterusnya). Chip terpilih berlatar hitam atau lime.

**Kartu data** (tukang cukur, kamar, penghuni, layanan)
- Kartu putih, sudut 24px. Foto bulat di atas, nama tebal, jabatan atau info kecil abu-abu, chip kategori kecil, lalu **status dengan titik berwarna** di bagian bawah. Menu `...` di pojok kanan atas.
- Disusun sebagai grid yang menyesuaikan lebar layar.

**Kartu aktivitas**
- Kartu yang sedang aktif atau paling penting berlatar **lime**; yang lain putih.
- Berisi ikon dalam lingkaran, judul, waktu, dropdown status berbentuk pil, dan tombol bulat hitam berpanah.

**Panel ringkasan gelap**
- Panel hitam bersudut bulat di sisi kanan (atau sheet dari bawah di HP) berisi kartu angka kecil (contoh: pemasukan hari ini, jumlah transaksi), daftar dokumen atau berkas, dan target atau catatan.

**Tombol**
- Utama: pil hitam, teks putih. Sekunder: pil putih atau lime. Aksi cepat pada kartu: tombol bulat hitam berikon.

**Status**
- Selalu titik berwarna + teks, tidak hanya warna.

| Konteks | Teks | Warna |
|---|---|---|
| Kamar | Terisi | `--ok` |
| Kamar | Kosong | `--neutral` |
| Kamar | Perbaikan | `--danger` |
| Tagihan | Lunas | `--ok` |
| Tagihan | Sebagian / Telat | `--warn` |
| Tagihan | Belum bayar | `--danger` |
| Booking | Menunggu | `--warn` |
| Booking | Dikonfirmasi / Selesai | `--ok` |
| Booking | Ditolak / Batal | `--danger` |
| Tukang cukur / akun | Aktif | `--ok` |
| Tukang cukur / akun | Nonaktif | `--neutral` |

## Penerapan di halaman Alkhaa

| Halaman | Penerapan |
|---|---|
| Dashboard Super Admin | Statistik besar di kepala (pemasukan bulan ini, pengeluaran, laba, kamar terisi). Kartu ringkas per usaha. Panel gelap untuk tagihan telat dan stok menipis. |
| Kasir barber | Kartu layanan besar yang bisa diketuk dikelompokkan per kategori. Kartu transaksi berjalan berlatar lime. Panel gelap berisi keranjang dan tombol "Simpan". |
| Tukang cukur | Grid kartu: foto, nama, jenis bagi hasil, status aktif. |
| Kamar | Grid kartu: nomor kamar, tipe, harga per bulan atau tahun, status berwarna, foto. |
| Penghuni dan tagihan | Daftar kartu atau tabel ringan dengan chip filter (Semua, Telat, Belum bayar, Lunas). |
| Booking | Daftar kartu aktivitas dengan dropdown status. |
| Laporan | Kepala dengan filter periode, angka besar, grafik sederhana satu warna (hitam dengan sorotan lime), tombol export PDF dan Excel. |
| Booking publik | Halaman tunggal sangat sederhana, satu kolom, kartu layanan besar, satu tombol utama hitam. |

## Aturan implementasi

- Buat komponen yang dipakai ulang: `StatNumber`, `StatusDot`, `Chip`, `FilterBar`, `DataCard`, `ActivityCard`, `SidePanel`, `PillButton`, `PageHeader`.
- Definisikan token di `tailwind.config` atau CSS variable di atas; jangan menulis warna langsung di komponen.
- Dukung layar kecil lebih dulu, lalu perlebar untuk tablet dan desktop.
- Teks antarmuka Bahasa Indonesia.
- Sebelum menyusun banyak halaman, buat dulu satu halaman contoh (dashboard) dan minta persetujuan gayanya, baru terapkan ke halaman lain.
