# Desain: Masukan Anonim dari Pengelola

Tanggal: 2026-11-29 · Status: menunggu persetujuan · Ukuran: proyek (2 repo + migrasi)

## Tujuan
Pengelola tidak bisa melihat siapa pengirim masukan. Penghuni tetap bisa melihat riwayat, status, dan tanggapan miliknya. Identitas hanya disertakan bila pengelola butuh tahu kamarnya untuk menindak.

## Aturan anonim

| Jenis / fitur | Kategori | Subkategori | Identitas |
|---|---|---|---|
| Komplain | Fasilitas Kamar | Listrik, Internet, AC, Furniture Kamar, Lainnya | Nama dan kamar disertakan (alur sekarang) |
| Komplain | Fasilitas Umum | Listrik, Air, Keamanan, Kebersihan, Pelayanan, Lainnya | Anonim |
| Saran, Kritik | daftar sekarang, tanpa pengelompokan | - | Anonim |
| Feedback bulanan, exit survey | - | - | Anonim |

"Listrik" dan "Lainnya" ada di kedua kategori, jadi penentunya pasangan kategori dan subkategori. Listrik di Fasilitas Umum berarti listrik di area bersama, bukan di kamar.

Aturannya satu fungsi di server: beridentitas hanya bila jenis Komplain, kategori Fasilitas Kamar, dan subkategori sah untuk Fasilitas Kamar. Pasangan yang tidak sah ditolak. Selain itu anonim.

### Kalimat anonimitas
Tampil di form masukan, kartu feedback bulanan, dan exit survey, persis:

> Semua jenis feedback bersifat anonim kecuali pelaporan (komplain) dalam fasilitas kamar.

### Form Komplain
1. Kategori: Fasilitas Umum atau Fasilitas Kamar.
2. Subkategori: pilihannya mengikuti kategori. Ganti kategori mereset pilihan.
3. "Sebutkan lainnya": isian teks, hanya muncul dan wajib (3-100 karakter) saat subkategori Lainnya dipilih, di kedua kategori. Berlaku juga untuk Saran dan Kritik. Server mengabaikan nilainya bila bukan Lainnya.
4. Judul singkat (tetap).
5. Rincian: field dan label yang sekarang, tidak ada field tambahan (wajib, 10-2000 karakter).

### Penyimpanan: struktur dan tulisan sama di Teman Rara dan Ops
Komplain Fasilitas Kamar disimpan di `tenant_complain`, Fasilitas Umum di `tr_masukan_anonim`. Keduanya punya tiga kolom yang sama, berisi teks persis seperti yang dilihat penghuni:

| Kolom | Isi |
|---|---|
| `kelompok` | "Fasilitas Kamar" atau "Fasilitas Umum" |
| `subkategori` | "Listrik", "Furniture Kamar", "Kebersihan", dst. |
| `kategori_lainnya` | teks isian saat Lainnya, selain itu kosong |

Teman Rara dan Ops menampilkan kolom ini apa adanya, tanpa pemetaan label sendiri. Bila Lainnya: "Lainnya: teks".

Kolom lama `category` tetap diisi karena wajib dan dipakai aturan Ops: nilainya sama dengan subkategori, kecuali "Furniture Kamar" menjadi `Fasilitas` dan "Kebersihan" menjadi `kebersihan`. `CHECK(category)` tidak berubah. "Furniture Kamar" tetap memicu aturan kerusakan kamar.

Pada `tenant_complain` ketiga kolom ditambahkan dengan `ALTER TABLE ... ADD COLUMN` (boleh kosong, tanpa membangun ulang tabel). Baris lama tidak diubah; bila `subkategori` kosong, kedua aplikasi menampilkan `category` ("kebersihan" sebagai "Kebersihan"). Semua `INSERT` ke tabel ini di kedua repo sudah menyebut nama kolom (sudah dicek), jadi penambahan kolom tidak merusaknya.

Saran/Kritik tidak berkelompok: `kelompok` kosong, `subkategori` berisi label kategori.

## Non-goal
- Foto pada komplain anonim (versi pertama).
- Push notifikasi perubahan status komplain anonim; penghuni melihatnya di riwayat.
- Anonimisasi data lama (keputusan terpisah, produksi tidak disentuh).
- Modul input manual Feedback di Ops (masukan lisan yang diketik admin) dan CSAT Ops.
- Mengubah struktur tabel milik Ops, kecuali menambah tiga kolom opsional di `tenant_complain` (lihat Penyimpanan). `feedback` tidak diubah.

## Anti-goal
Nama disembunyikan di layar tetapi ID penghuni, nama, atau kamar masih tersimpan di baris masukan, notifikasi, atau log.

## Pendekatan
- **A, dipilih:** tabel anonim baru + tampilan di Ops. Bisa direkap, riwayat penghuni tetap ada.
- B, ditolak: hanya kirim ke Telegram. Tidak ada penyimpanan, jadi tidak ada riwayat.
- C, ditolak: sembunyikan nama di tampilan saja. Identitas tetap ada di database.

## Data (migrasi `013`)
Semua tabel baru `WITHOUT ROWID` supaya urutan simpan tidak bisa dijajarkan. Id = UUID acak penuh.

- `tr_masukan_anonim`: `id` PK, `kode_samaran`, `jenis`, `category`, `kelompok`, `subkategori`, `kategori_lainnya`, `judul`, `isi`, `periode` ('YYYY-MM'), `status` (default 'Menunggu'), `response_note`, `responded_by`, `responded_at`. Tanpa tanggal kirim.
- `tr_feedback_partisipasi`: PK (`id_penghuni`, `periode`). Hanya mencegah isian ganda.
- `tr_feedback_anonim`: `id` PK, `periode`, `rating`, `komentar`. Tidak ada penghubung ke tabel partisipasi. Keduanya ditulis dalam satu transaksi.
- `tr_exit_survey`: dibangun ulang `WITHOUT ROWID`, isinya disalin.
- `tr_feedback_rutin`: tidak ditulis lagi. Baris lama dibiarkan sampai keputusan data lama. Cek "sudah isi bulan ini" membaca tabel partisipasi **dan** tabel lama.

### Kode samaran
`kode_samaran = HMAC-SHA256(ANONIM_SECRET, id_penghuni + ":" + id_masukan)`, berbeda di tiap baris, sehingga dua masukan dari orang yang sama tidak terlihat berhubungan.

Riwayat penghuni: server membaca semua baris, menghitung ulang kode dengan id penghuni yang sedang login, lalu menampilkan yang cocok. Cukup untuk ratusan sampai beberapa ribu baris (90 kamar); kalau lebih, batasi per rentang periode.

`ANONIM_SECRET`: Worker secret (`wrangler secret put`), tidak masuk repo, GitHub Variables, atau database. Bila kosong, pengiriman anonim ditolak (tidak ada fallback beridentitas). Bila hilang atau diganti, riwayat lama tidak lagi tampil ke penghuni.

## Teman Rara
- Form (susunan di atas): kalimat anonimitas selalu tampil. Di bawah pilihan subkategori tampil status pilihan: "Nama dan kamar kamu disertakan" atau "Anonim". Untuk yang anonim: "Jangan tulis nama atau nomor kamar. Sebutkan lokasi masalahnya, misalnya kamar mandi lantai 2." Unggah foto disembunyikan.
- Setelah kirim anonim: kembali ke daftar pengaduan.
- Riwayat: masukan anonim tampil dengan status, tanggapan, dan bulan. Selama 'Menunggu' pemilik bisa membatalkan (server mencocokkan kode). Riwayat lama dari `feedback` dan `tenant_complain` tetap tampil.
- Telegram: Komplain anonim mengirim "Komplain anonim baru [kategori]: judul", tanpa nama dan kamar, supaya masalah air atau keamanan tidak terlewat. Saran, Kritik, feedback bulanan, dan exit survey tidak mengirim notifikasi.
- Exit survey: notifikasi dan pengajuan checkout tidak berubah. Teks anonim yang lama diganti kalimat anonimitas di atas. Feedback bulanan dan exit survey tidak punya halaman riwayat.
- Log: error pada penyimpanan masukan, feedback, dan checkout tidak boleh mencetak objek error Drizzle (memuat parameter query). Cetak nama tahap dan pesan penyebab saja.

## Ops (`kost-tiga-dara`)
- Halaman Feedback & Pengaduan mendapat bagian "Masukan Anonim": filter belum selesai/semua, ubah status, tulis tanggapan. Aturan akses, status, dan wajib tanggapan saat menutup sama dengan pengaduan biasa. `kode_samaran` tidak pernah dikirim ke browser atau audit log.
- Semua tempat yang menampilkan kategori pengaduan (panel Pengaduan, daftar edit, laporan bulanan, alasan Maintenance) memakai `kelompok` dan `subkategori`.
- Form input dan edit Komplain di Ops memakai pilihan Kategori dan Subkategori yang sama persis, termasuk isian Lainnya, dan menulis ketiga kolom itu. Input manual oleh admin tetap menyertakan nama penghuni. Edit tidak boleh meninggalkan `subkategori` yang bertentangan dengan `category`.
- Komplain anonim tidak memicu status Maintenance kamar (kamarnya tidak diketahui).
- Hitungan pengaduan belum selesai dan laporan bulanan Kinerja Admin ikut menghitung Komplain anonim (kamar "-", tanggal diisi bulan). Saran dan Kritik tidak dihitung.
- KPI waktu respons pengaduan hanya menghitung komplain beridentitas, karena komplain anonim tidak menyimpan tanggal kirim.
- Rekap feedback bulanan dan exit survey: tidak dibuat di versi ini (belum ada layarnya sekarang). Saat dibuat: gabungan saja, minimal 5 jawaban.

Grafik mingguan laporan Kinerja Admin menghitung Komplain anonim di titik terpisah "Anonim", karena minggu kirimnya tidak disimpan.

## Batas anonimitas
- Orang yang memegang database dan `ANONIM_SECRET` sekaligus bisa mencocokkan pengirim. Akses Cloudflare yang bisa memasang atau mengganti kode Worker sama kuatnya.
- Pengelola dengan akses database bisa membandingkan isi sebelum dan sesudah (riwayat/cadangan) untuk memperkirakan waktu kirim. Jam notifikasi Telegram komplain anonim juga terlihat.
- Isi dan gaya tulisan bisa mengungkap penulis. Responden yang sedikit juga.
- Dengan dua cadangan, atau pemulihan ke titik waktu tertentu (point-in-time restore) Turso, pemegang database bisa langsung memasangkan baris baru di `tr_feedback_partisipasi` (ada `id_penghuni`) dengan baris baru di `tr_feedback_anonim`.
- Exit survey disimpan per bulan, dalam transaksi yang sama dengan pengajuan checkout. Kalau checkout hanya 1-3 per bulan, pengisinya bisa ditebak dari jumlahnya saja.
- Orang yang bisa membuka Workers Logs bisa mencocokkan jam request dengan jam pesan Telegram, lalu menghubungkannya dengan orang tertentu.
- Karena itu cadangan database harus disimpan di tempat yang tidak bisa diakses pengelola. Akses Turso dan Workers Logs juga begitu.

Keputusan terbuka: pengiriman anonim belum dibatasi (tanpa rate limit).

## Pengujian
Vitest: aturan anonim per jenis dan subkategori; teks Lainnya wajib hanya saat Lainnya; baris anonim tidak memuat id, nama, atau kamar; penghuni hanya melihat dan membatalkan miliknya; secret kosong ditolak; notifikasi tanpa nama dan kamar; feedback ganda tetap ditolak. Perbarui `cek-skema` dan `scripts/setup-replika.mjs`.

## Urutan rilis
1. Migrasi `013` (termasuk tiga kolom di `tenant_complain`; replika uji ikut diperbarui) dan pasang `ANONIM_SECRET`.
2. Ops (bagian Masukan Anonim) lebih dulu, supaya masukan tidak terkirim ke tempat yang belum bisa dibaca.
3. Teman Rara. Push ke `master` langsung deploy, jadi dikerjakan di branch.

## Diserahkan ke builder
Nama fungsi, tata letak, teks kecil, cara memecah komponen.
