# Arsitektur Teman Rara (kondisi 4 Nov 2026)

Dokumen ini menggantikan `LAPORAN-PENGERJAAN.md` (arsip per 23 Jul 2026, sebagian sudah usang: menyebut Vercel Cron dan `src/proxy.ts`).

## Komponen

| Bagian | Teknologi | Catatan |
|---|---|---|
| Aplikasi | Next.js 16 (App Router) di Cloudflare Workers via OpenNext | `middleware.ts` edge, bukan `proxy.ts` (OpenNext belum mendukung) |
| Cron | `cron-worker/` (Worker terpisah), tiap 15 menit | Memanggil `GET /api/cron/harian` dengan `CRON_SECRET`. Semua job harus idempoten |
| Auth | Clerk (penghuni) | Pengelola bekerja di Ops (instance Clerk berbeda) |
| Database | Turso (libSQL), **dibagi dengan aplikasi Ops** | Skema Ops dikelola di repo `kost-tiga-dara` |
| Berkas unggahan | Cloudflare R2 (`R2_*`), disajikan lewat `/api/berkas/[id]`; selama `R2_*` kosong ke Google Drive | Tidak publik; cek kepemilikan sebelum stream. ID `r2_<jenis>_<32 hex>`, bucket sama dengan Ops. Bukti pelanggaran: unggahan baru Ops di R2 (`/api/ops/berkas/r2_pelanggaran_<32 hex>`), catatan lama di Drive; produksi wajib memakai bucket `R2_*` yang sama dengan Ops |
| Dokumen | Google Drive (OAuth refresh token) | Peraturan, panduan, kontrak |
| Push | Web Push (VAPID) | Hanya push yang aktif; email dan in-app belum ada |
| Notifikasi pengelola | Telegram Bot (`lib/telegram.ts`) | Pendaftaran, bukti bayar, pengaduan, saran/kritik, pengajuan, dan cron gagal. Secret `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID` (di worker utama dan cron-worker). Perintah `wrangler` untuk cron-worker harus memakai `--name teman-rara-cron` atau `--config cron-worker/wrangler.toml` |

## Hak tulis ke tabel milik Ops

Hanya yang ini (cek ulang dengan `grep -rnE "\.(insert|update|delete)\(" src`):

- `INSERT booking` (pendaftaran publik, status `Pending`)
- `INSERT tenant_complain`, dan `UPDATE tenant_complain.status` ke `Dibatalkan` (milik sendiri)
- `INSERT feedback`
- `UPDATE active_tenant` kolom `email` (hanya bila kosong) dan `no_hp`
- `UPDATE pelanggaran_peraturan` hanya kolom `keberatan_pada` dan `keberatan_alasan` (banding atas catatan milik sendiri yang masih dalam batas waktu)
- `INSERT audit_log` (jejak banding penghuni)

`src/lib/poin/hitung.ts` adalah salinan dari `kost-tiga-dara/src/lib/poin/hitung.ts`: ubah di sana dulu, lalu salin ulang.

Tabel baru berawalan `tr_`, dibuat lewat `db/migrations/NNN_*.sql` (aditif; dijalankan manual ke Turso).

## Migrasi

Urutan: `003` → `004` → `005` → `006` → `007` → `008_rate_limit` → `009_kode_klaim` → `010` → `012` → `013` → `014` → `015_pelanggaran_sync` (butuh migrasi Ops 040 dan 041 lebih dulu). Migrasi **dijalankan manual** di Turso sebelum kode yang memakainya di-deploy. `_replika_*` hanya untuk DB lokal/test.

## Pengujian

```bash
npm run typecheck && npm run lint && npm test
```

- Test memakai DB SQLite sementara yang dibangun dari `db/migrations/` (`tests/helpers/db-uji.ts`).
- CI (`.github/workflows/deploy.yml`) menjalankan ketiganya sebelum build dan deploy.
- `npm run db:cek-skema` membandingkan `src/db/schema.ts` dengan DB (mingguan lewat `cek-skema.yml`, token read-only).
- Skrip di `scripts/` yang menulis ke DB menolak jalan terhadap non-file kecuali `--ya-ini-produksi`.

## Klaim akun

Penghuni menghubungkan akun Clerk dengan: nomor kamar + nama (lengkap atau panggilan) + nomor HP + **email yang sudah diverifikasi Clerk sama dengan `active_tenant.email`** (huruf besar/kecil diabaikan; Gmail juga mengabaikan titik dan `+alias`). Email adalah bukti kepemilikan utama; nama dan HP bukan rahasia. Penghuni dengan email kosong di data tidak bisa klaim, perbaiki dulu emailnya di Ops. Mekanisme kode klaim sudah dihapus dari kode; tabel `tr_claim_code` di produksi kosong dan boleh di-DROP. Untuk memutus tautan akun (ganti akun Clerk, akun revoked): `npm run klaim:reset -- --kamar N --ya-ini-produksi`.

## Keamanan yang berlaku

- Rate limit berbasis tabel `tr_rate_limit` (bukan memori): pendaftaran 3/jam/IP, ketersediaan 30/menit/IP, klaim akun 5/15 menit/akun dan 120/jam/IP, upload bukti 10/jam/penghuni. Fail-open bila DB gagal.
- IP dari `cf-connecting-ip` saja.
- Validasi berkas: ukuran 2 MB, tipe, dan magic bytes. Foto dikompres di browser.
- Service worker hanya menyimpan beranda publik dan aset statis.
- Dokumen internal hanya untuk penghuni aktif.
