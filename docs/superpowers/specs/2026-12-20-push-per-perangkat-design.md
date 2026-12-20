# Desain: Izin Push Wajib dan Pengiriman Terbagi (Workers Free)

Tanggal: 2026-12-20 · Status: menunggu persetujuan · Ukuran: sedang (tanpa migrasi database)

Menggantikan versi sebelumnya yang memakai toggle per perangkat dan kolom `pengumuman_aktif`. Keduanya dibatalkan.

## Tujuan
1. Setiap penghuni wajib mengizinkan notifikasi push di perangkatnya untuk memakai halaman penghuni.
2. Pengiriman ke banyak perangkat tidak melewati batas Cloudflare Workers Free (CPU 10 ms dan 50 permintaan keluar per proses), tanpa pindah ke paket berbayar.

## Keputusan pengguna
- Toggle notifikasi tidak bisa dimatikan; semua penghuni wajib mengaktifkan izin push.
- Teks untuk iOS: "Untuk perangkat iOS, tambahkan Teman Rara ke Layar Utama/Home Screen".
- Tetap di Workers Free; pengiriman dipecah.
- Saluran khusus developer dan lingkungan uji terpisah **dibatalkan**.

## Kondisi sekarang (data produksi 2026-12-20)
- 27 penghuni aktif, 2 punya perangkat terdaftar (3 perangkat aktif, semuanya Apple Web Push). Nol pengaturan push yang dimatikan.
- Toggle di Profil hanya menulis `push_enabled` dan tidak meminta izin; izin hanya diminta kartu "Aktifkan pemberitahuan" di Beranda.
- Pengukuran lokal (Node 24, satu putaran, 600 pengiriman): sekitar 0,9 ms CPU per perangkat untuk `buildPushPayload`. Angka kasar; CPU Workers bisa berbeda.
- Dengan gerbang wajib, penerima pengumuman naik dari 3 menjadi sekitar 35-60 perangkat, yaitu sekitar 30-55 ms CPU: 3 sampai 5 kali batas 10 ms.
- `kirimKeSemua` mengirim ke semua perangkat dalam satu proses. Cron memanggil `kirimKePenghuni` satu penghuni per putaran di dalam loop, sehingga seluruh pengiriman satu putaran menumpuk dalam satu proses.
- Binding `WORKER_SELF_REFERENCE` ada di `wrangler.jsonc` (dipasang untuk OpenNext) tetapi belum ada kode yang memanggilnya. `fetch` ke alamat `workers.dev` sendiri diblokir Cloudflare (error 1042), jadi pemanggilan diri harus lewat binding.
- Ops tidak membaca atau menulis tabel push.
- Bug: `POST /api/push/subscribe` menimpa `id_penghuni` dengan kosong saat pendaftaran datang dari pengunjung yang belum login.

## Non-goal
- Saluran developer, lingkungan uji, endpoint uji.
- Naik ke Workers Paid (ditolak pengguna).
- Pemicu notifikasi status checkout dan status pembayaran dari Ops (jalur kirimnya siap dipakai, pemicunya pekerjaan terpisah).
- Mengurangi CPU halaman biasa (SSR). Bila `exceededCpu` tetap muncul di halaman biasa setelah ini, satu-satunya jalan keluar yang pasti adalah Workers Paid.
- Mengubah Ops. Tanpa migrasi database.

## Pendekatan

### 1. Semua notifikasi ke semua perangkat terdaftar
- Tidak ada bedanya pengumuman dan notifikasi penting di sisi penerima. `push_enabled` tidak lagi dibaca atau ditulis (kolom dan barisnya dibiarkan). `simpanPreferensi` dihapus.
- Toggle di Profil diganti kartu status tanpa saklar (lihat Klien).

### 2. Pengiriman terbagi
- `src/lib/push.ts` dipisah: `kirimLot(daftar)` (menyiapkan dan mengirim satu kelompok kecil) dan `kirimTerbagi(daftar)` (memecah).
- `daftar` = larik `{ langganan: { endpoint, p256dh, auth }, isi }`, jadi isi boleh berbeda per perangkat (dipakai cron).
- `kirimTerbagi`: bila jumlahnya ≤ `K` kirim langsung di proses ini. Bila lebih, pecah menjadi kelompok isi `K`, panggil `WORKER_SELF_REFERENCE.fetch("https://self/api/push/lot", ...)` untuk semua kelompok **paralel**, ulangi sekali untuk kelompok yang gagal, lalu catat perangkat yang mati (404/410) dengan satu `UPDATE` di proses pemanggil.
- `K` = 3 (konstanta, bisa diganti lewat variabel Worker `PUSH_PER_LOT`). Pada ±0,9 ms per perangkat, tiga perangkat memakai ±3 ms dari jatah 10 ms, sisanya untuk pemrosesan permintaan. Nilai ini perkiraan dan harus dipantau.
- Bila binding tidak tersedia (tes, dev lokal), kelompok dikirim berurutan di proses yang sama.
- Rute baru `POST /api/push/lot`: dijaga `CRON_SECRET` (`cocokSecret`), body divalidasi zod (maksimal 10 entri), memanggil `kirimLot`, mengembalikan `{ terkirim, mati: string[] }`. Tidak membaca database.
- Batas atas: satu pemanggil bisa melayani sekitar 40 kelompok (≈120 perangkat) sebelum menyentuh 50 permintaan keluar. Di atas itu perlu gelombang berikutnya; tidak dibangun sekarang karena penghuni baru 27.

### 3. Cron tidak menumpuk pengiriman
- `jalankanPengingatJatuhTempo` dan `sinkronStatusPengaduan` mengumpulkan pesan lebih dulu, lalu mengirim sekaligus lewat fungsi baru `kirimKePenghuniBanyak(pesan: { id_penghuni, isi }[])`: satu kueri langganan untuk semua penghuni, lalu `kirimTerbagi`.
- Maksimal 10 pengingat dan 10 perubahan pengaduan diproses per putaran. Yang tersisa belum tercatat pada tabel penjaga, jadi diambil putaran 15 menit berikutnya. Ini membatasi CPU dan jumlah kueri satu proses.
- Urutan "catat penjaga lalu kirim" tidak diubah.

### 4. Perbaikan bug langganan
- `POST /api/push/subscribe`: `id_penghuni` hanya ditimpa bila ada sesi penghuni. Perangkat yang berpindah pemakai (login penghuni lain di peramban yang sama) berpindah ke penghuni baru.

## Klien

### Gerbang
- `GerbangPush` (komponen klien) membungkus halaman penghuni lewat `layout.tsx` di `kamar/`, `pengaduan/`, `profil/`, `pengajuan/`. Beranda, pendaftaran, dan halaman masuk tidak digerbang.
- Pengecekan sinkron dulu: `Notification.permission === "granted"` dan ada langganan di peramban → halaman langsung tampil tanpa kedipan. Bila izin sudah ada tetapi belum ada langganan, daftar ulang diam-diam. Pada saat itu perangkat dikirim ke server (menautkan ke penghuni).
- Selain itu tampil layar penuh yang tidak bisa ditutup:
  - iOS dan bukan mode aplikasi (tidak dibuka dari ikon): "Untuk perangkat iOS, tambahkan Teman Rara ke Layar Utama/Home Screen".
  - Dibuka dari ikon Layar Utama atau Android/desktop: tombol "Aktifkan notifikasi" (permintaan izin dari ketukan pengguna, syarat iOS).
  - Android (usulan, belum teruji di perangkat): "Gunakan Chrome dan jangan buka dari dalam WhatsApp atau Instagram."
  - Izin ditolak: "Izin notifikasi ditolak. Ubah di pengaturan peramban atau perangkat, lalu muat ulang."
  - Tidak didukung: "Perangkat atau peramban ini belum mendukung notifikasi. Buka dengan Chrome atau Safari."
- **Saklar peluncuran:** gerbang hanya aktif bila variabel Worker `GERBANG_PUSH = "1"`. Bawaannya mati. Variabel dipasang lewat dashboard Cloudflare (`keep_vars: true` menjaganya antar-deploy), jadi bisa dihidupkan dan dimatikan tanpa deploy. Alasan: gerbang bisa mengunci penghuni, dan tidak ada lingkungan uji.

### Status di Profil
- `PengaturanNotifikasi` menjadi kartu status tanpa saklar: "Notifikasi aktif di perangkat ini" (hijau) atau penjelasan keadaan sebenarnya. Tidak lagi membaca `awal` dari DB.

### Berkas bersama
- `src/lib/push-klien.ts`: `urlBase64ToUint8Array`, `daftarkanPerangkat()`. Dipakai gerbang dan kartu Beranda (menggantikan salinan di `notification-opt-in.tsx`).

## Peluncuran dan pemantauan
1. Deploy dengan `GERBANG_PUSH` mati. Tidak ada perubahan database.
2. Uji alur penting di akun sendiri: buat pengaduan, tanggapi dari Ops → push hanya ke perangkat akun itu (jalur `kirimKePenghuni`).
3. Hidupkan gerbang. Penghuni mengaktifkan bertahap, jadi jumlah perangkat naik bertahap.
4. Pengumuman pertama ke banyak perangkat dipantau: dashboard **Workers & Pages → teman-rara → Metrics → Errors by outcome** (cari `exceededCpu`) dan Observability. Bila ada, turunkan `PUSH_PER_LOT` lewat dashboard.
5. Pengumuman ke penghuni (di luar aplikasi) sebelum gerbang dihidupkan: siapa yang terdampak dan cara aktifnya, terutama iPhone.

## Risiko yang diketahui
- Penghuni yang perangkatnya tidak mendukung (iOS < 16.4, peramban dalam aplikasi, izin ditolak) tidak bisa membuka tagihan, WiFi, dan pengaduan. Tidak ada jalur pengecualian di versi ini.
- Angka CPU per kelompok belum teruji di Workers sungguhan; `K` bisa perlu diturunkan.
- Pengiriman per kelompok yang gagal dua kali hilang (dicatat di log), tidak dikirim ulang oleh cron.
- Dukungan Android belum terkonfirmasi sumber resmi dan belum diuji di perangkat nyata.

## Pengujian
- Vitest `tests/push.test.ts` (mock `buildPushPayload` dan `fetch`; binding diganti objek tiruan):
  - ≤ `K` perangkat dikirim langsung tanpa memanggil binding; > `K` dipecah menjadi kelompok isi `K` dan semuanya dikirim.
  - kelompok gagal diulang sekali; perangkat 404/410 ditandai `deleted_at` dengan satu `UPDATE`.
  - tanpa binding, kelompok dikirim berurutan.
  - `kirimKeSemua` dan `kirimKePenghuniBanyak` mengirim walau `push_enabled = 0`.
- Vitest rute `/api/push/lot`: tanpa atau dengan rahasia salah → 401; body tidak valid atau > 10 entri → 400; sukses mengembalikan `terkirim` dan `mati`.
- Vitest cron: maksimal 10 pengingat per putaran; yang tersisa diproses putaran berikutnya; pesan terkumpul dikirim lewat satu panggilan.
- Vitest subscribe: pendaftaran tamu tidak melepas `id_penghuni`; sesi penghuni lain memindahkan tautan.
- Tes komponen klien tidak ada (tidak ada infrastruktur). Uji manual di Chrome komputer lewat server uji lokal yang sudah ada, lalu di iPhone dan Android nyata setelah deploy dengan gerbang mati.

## Diserahkan ke builder
Nama berkas dan fungsi pendukung, detail visual layar gerbang dan kartu status, bentuk pesan galat, ambang `K` awal bila pengukuran di Workers menyarankan lain.
