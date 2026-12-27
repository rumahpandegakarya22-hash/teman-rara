# Desain: Poin Sanksi untuk Penghuni

Status: menunggu persetujuan (27 Des 2026). Belum ada kode.
Dasar: `kost-tiga-dara/docs/superpowers/specs/2026-11-28-sistem-poin-pelanggaran-design.md` (tahap 5).

## Tujuan
Penghuni (1) mendapat push saat kena pelanggaran, (2) melihat poin dan sanksinya, (3) mengajukan banding dari Teman Rara.

Perubahan dari desain 28 Nov: keberatan tidak lagi hanya lewat WA. Jalur WA tetap ada.

Bukan cakupan versi ini: foto pada banding, pembayaran denda, perubahan apa pun di Ops.

## Pendekatan
| | Isi | Untung / rugi |
|---|---|---|
| **A (dipilih)** | Teman Rara membaca DB bersama, mesin hitung disalin dari Ops | Ops tidak diubah; aturan hitung ada di dua repo |
| B | Panggil API Ops | Tanpa duplikasi; perlu autentikasi antar-app baru |
| C | Ops menulis tabel ringkasan | Sederhana dibaca; poin basi karena Ops tanpa cron |

## Apa yang terlihat penghuni
Sebuah catatan tampil hanya bila: milik penghuni yang login, sudah `diberitahu_pada`, `poin_berlaku_sejak` terisi, dan tanggal kejadian sejak tanggal itu.

- Kartu di `/kamar`: total poin aktif, tautan ke `/kamar/poin`. Tidak ada tab baru.
- `/kamar/poin`: total poin aktif, tanggal hangus terdekat, daftar catatan (tanggal, kode, nama, poin, deskripsi, foto bukti, status, batas banding), daftar sanksi (nama, denda, jatuh tempo, status).
- Status: `Bisa dibanding sampai ...`, `Banding diproses`, `Berlaku`, `Banding diterima`, `Dibatalkan`.
- `dicatat` yang sudah lewat batas banding tanpa keberatan dianggap `Berlaku` (Ops baru menuliskannya saat halamannya dibuka).

Tidak pernah dikirim ke browser: saksi, pelapor, pencatat, tautan berkas asli, alasan void (diputuskan 27 Des).

### Foto bukti
- Rute `/api/pelanggaran/[id]/bukti`, `id` = nomor catatan, bukan ID berkas.
- Rute mengecek catatan itu milik penghuni yang login dan memang tampil baginya, lalu mengambil ID berkas dari `bukti_url` dan mengalirkannya. Hanya JPG, PNG, PDF.
- Unggahan bukti baru disimpan Ops di R2 (`bukti_url` = `/api/ops/berkas/r2_pelanggaran_<32 hex>`); catatan lama berupa tautan Drive. Hanya dua bentuk itu yang diterima.
- Produksi wajib memakai bucket `R2_*` yang sama dengan Ops.
- Berkas bukti Drive bisa berada di folder yang sama dengan dokumen penghuni, jadi izin ditentukan oleh catatan, bukan folder.
- Token Teman Rara bisa membaca folder itu (dicek dengan env lokal; env produksi belum dicek). Ops tidak diubah.

### Menjaga pelapor tetap anonim
Deskripsi dan foto tampil apa adanya; aplikasi tidak bisa mengenali nama di dalamnya. Admin tidak boleh menulis nama pelapor atau saksi di deskripsi, dan harus memotong atau menutup nama pada tangkapan layar chat sebelum mengunggah.

## Push
Cron 15 menit yang ada mendapat satu job baru. Peristiwa:

| Peristiwa | Syarat | Judul |
|---|---|---|
| `baru` | diberitahu, masih dalam masa banding | Pelanggaran tercatat |
| `putusan` | ada keberatan, sudah diputus (`berlaku`/`dibatalkan`), maksimal 7 hari lalu | Banding diterima / Banding ditolak |

Tautan `/kamar/poin`. Tabel baru `tr_pelanggaran_sync (pelanggaran_id, peristiwa, created_at)`, kunci utama dua kolom pertama, mencegah kirim ganda (migrasi 015). Syarat waktu mencegah catatan lama terkirim saat pertama dirilis. Maksimal 10 per putaran.

## Banding
- Tombol pada catatan yang masih bisa dibanding; teks 10–500 karakter; sekali saja.
- Server action menulis `keberatan_pada` (WIB, `YYYY-MM-DD HH:MM`) dan `keberatan_alasan` dengan satu `UPDATE` bersyarat: id catatan, id penghuni dari sesi, `status='dicatat'`, tidak void, belum ada keberatan, `diberitahu_pada` ada dan belum lewat `poin_jam_keberatan`. Nol baris berubah = pesan "sudah tidak bisa dibanding".
- Baris `audit_log` ditambahkan, rate limit per penghuni, Telegram ke pengelola.
- Owner memutuskan di Ops dengan tombol yang sudah ada.

## Data
- Baca: `pelanggaran_peraturan`, `sanksi_penghuni`, `app_config` (`poin_berlaku_sejak`, `poin_jam_keberatan`).
- Tulis ke tabel milik Ops (baru): dua kolom keberatan di `pelanggaran_peraturan`, `INSERT audit_log`. Dicatat di `docs/ARSITEKTUR.md`.
- `src/lib/poin/hitung.ts`: salinan dari `kost-tiga-dara/src/lib/poin/hitung.ts` beserta tesnya.
- Replika tes untuk tabel Ops di atas.

## Tes
Penyaringan per penghuni, saksi tidak ikut terkirim, foto bukti milik orang lain ditolak, catatan belum diberitahu tersembunyi, banding di luar waktu atau milik orang lain ditolak, push tidak ganda, total poin sama dengan mesin Ops.

## Keterbatasan
- Baris sanksi dibuat Ops saat halaman pelanggaran dibuka setelah masa banding habis; sebelum itu sanksi belum tampil di Teman Rara.
- Admin lupa menekan "Tandai sudah diberitahu" = tidak ada push dan catatan tidak tampil.
- Aturan hitung di Ops berubah = salinan harus diperbarui.

## Rilis
Migrasi 015 dijalankan manual ke Turso sebelum deploy. Migrasi 040/041 Ops harus sudah ada di produksi, dan `poin_berlaku_sejak` harus diisi agar fitur tampil.
