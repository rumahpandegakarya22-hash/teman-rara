# Migrasi

Nama file tidak diganti karena sudah dipakai skrip dan sudah dijalankan di produksi.
Urutan dan statusnya:

| File | Isi | Catatan |
|---|---|---|
| 003_teman_rara | Tabel inti Teman Rara | Idempoten |
| 004_pendaftaran | Pendaftaran penghuni baru | |
| 005_pengingat_jatuh_tempo | Guard pengingat tagihan | |
| 006_pengajuan | Checkout dan pindah kamar | Pindah kamar sudah dihapus; `tr_pindah_request` di-drop Ops migrasi 030 |
| 007_nopol | Nopol pendaftar | |
| 008_nama_kendaraan | Nama kendaraan | Nomor 008 sama dengan file di bawah; keduanya berbeda isi |
| 008_rate_limit | Rate limit berbasis DB | Dijalankan terpisah dengan `scripts/migrasi.mjs` |
| 009_kode_klaim | Kode klaim akun | TIDAK DIPAKAI LAGI, jangan dijalankan |
| 010_cabut_akun_checkout | Trigger cabut akun saat checkout | |
| (011) | Tidak ada | Nomor dilewati |
| 012_survey_kontrak | Exit survey, feedback rutin, kontrak | |
| 013_masukan_anonim | Masukan dan feedback anonim, rebuild exit survey, tiga kolom `tenant_complain` | Sekali jalan lewat `scripts/migrasi.mjs`; bila diulang gagal utuh |
| 014_pengingat_cicilan | Guard pengingat jatuh tempo cicilan | Idempoten |
| 015_pelanggaran_sync | Guard push pelanggaran | Idempoten |

Produksi: `node --env-file=.env.local scripts/migrasi.mjs db/migrations/NNN_nama.sql --ya-ini-produksi`.
Replika lokal: `npm run db:replika` (daftar file ada di `scripts/setup-replika.mjs`).
Nomor berikutnya: 016.
