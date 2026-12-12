# Kebijakan Data Pelanggan Barbershop

Catatan singkat untuk pemilik dan staf tentang data pelanggan di fitur Pelanggan (CRM) dan pengingat WhatsApp.

## Data yang disimpan

- Nama dan nomor WhatsApp pelanggan.
- Tanggal lahir, jika pelanggan mau memberi (untuk ucapan ulang tahun).
- Catatan singkat, misalnya model rambut favorit. Jangan tulis data sensitif seperti kesehatan, agama, atau masalah pribadi.
- Persetujuan dihubungi beserta waktunya, dan waktu pelanggan menolak dihubungi.
- Riwayat kunjungan dari transaksi kasir, dan riwayat pengingat yang pernah dibuka lewat aplikasi.

## Persetujuan dan berhenti

- **Tanyakan dulu** ke pelanggan sebelum mencentang "Pelanggan setuju dihubungi lewat WhatsApp". Tanpa centang ini, pelanggan tetap tersimpan, tetapi tidak muncul di segmen dan tidak bisa diingatkan.
- Jika pelanggan meminta berhenti (misalnya membalas STOP), buka detail pelanggan lalu tekan **"Tidak mau dihubungi"**. Database langsung menonaktifkan tombol WhatsApp untuk pelanggan itu.
- Pelanggan bisa setuju lagi hanya atas permintaannya sendiri ("Pelanggan setuju dihubungi").
- Setiap template pesan sebaiknya diakhiri dengan cara berhenti, misalnya "Balas STOP jika tidak ingin menerima pesan seperti ini."

## Pengiriman pesan

- Tidak ada pengiriman otomatis atau massal. Aplikasi hanya membuka WhatsApp (`wa.me`) dengan pesan yang sudah terisi; staf memeriksa lalu menekan kirim sendiri.
- Jeda minimal **14 hari** antar pengingat untuk pelanggan yang sama. Aturan ini dikunci di database.

## Siapa yang bisa melihat

| Role | Akses |
|---|---|
| Super Admin | Semua: lihat, tambah, ubah, hapus pelanggan, atur template dan ambang segmen, export Excel |
| Kasir barber | Lihat, tambah, ubah pelanggan, catat pengingat. Tidak bisa menghapus dan tidak bisa export |
| Admin kost | Tidak punya akses ke data pelanggan barber |

Hak akses ditegakkan di database (RLS dan fungsi yang memeriksa role), bukan hanya di tampilan.

## Keamanan

- Nomor HP disimpan dalam satu format (`62xxxxxxxxxx`) dan **disamarkan di log aktivitas** (contoh `62812*****890`). Nomor pada booking online juga disamarkan di log; nomor lengkap hanya ada di data booking dan pelanggan. Jangan menulis nomor lengkap di log server atau pesan error.
- File export Excel berisi nomor lengkap. Simpan di perangkat yang aman, jangan dibagikan ke grup, dan hapus bila tidak dipakai lagi.
- Pelanggan yang meminta datanya dihapus: Super Admin membuka detail pelanggan lalu menekan "Hapus pelanggan". Riwayat pengingat ikut terhapus; transaksi lama tetap ada (dengan nama yang tercatat saat transaksi) karena dibutuhkan untuk pembukuan.
