# Poin Sanksi untuk Penghuni: Rencana Implementasi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Penghuni mendapat push, melihat poin dan sanksinya, dan mengajukan banding dari Teman Rara.

**Architecture:** Teman Rara membaca tabel pelanggaran milik Ops di DB bersama dan menghitung poin dengan salinan mesin Ops. Banding menulis dua kolom keberatan yang sudah dipakai Ops. Push lewat cron 15 menit dengan tabel penjaga `tr_`.

**Tech Stack:** Next.js 16 (OpenNext/Cloudflare), Drizzle + libSQL, Clerk, Vitest, Zod.

**Spec:** `docs/superpowers/specs/2026-12-27-poin-sanksi-penghuni-design.md`

## Global Constraints

- Repo `kost-tiga-dara` tidak diubah. Tidak ada migrasi yang mengubah tabel milik Ops.
- Tidak pernah dikirim ke browser: `saksi`, `dicatat_oleh`, `diputus_oleh`, `void_alasan`, `bukti_url` asli.
- Waktu pelanggaran: string WIB `YYYY-MM-DD HH:MM`.
- Catatan tampil hanya bila: milik penghuni yang login, `status` tidak null, `diberitahu_pada` terisi, `poin_berlaku_sejak` terisi, `tanggal >= poin_berlaku_sejak`.
- Batas banding: bisa selama `kini < diberitahu_pada + poin_jam_keberatan` (bawaan 48).
- Teks banding 10–500 karakter.
- Tidak ada dependency baru. Teks antarmuka bahasa Indonesia.
- Commit di branch `fitur/poin-sanksi`, tanpa push. Migrasi produksi dijalankan user.

## Review Focus

1. Kolom atau tabel Ops belum ada di produksi: `/kamar` tetap terbuka tanpa kartu poin (Task 6).
2. Banding dikirim dua kali: yang kedua ditolak, alasan pertama tidak tertimpa (Task 4).
3. Catatan di-void setelah diberitahu: tampil `Dibatalkan`, tanpa poin, tidak bisa dibanding (Task 2).
4. `bukti_url` kosong, bukan Drive, atau berkas hilang: tidak ada tautan atau 404, tanpa crash (Task 3).
5. Penghuni tanpa perangkat push: peristiwa tetap dicatat sekali, tidak diulang tiap putaran (Task 5).

---

### Task 1: Replika, skema, dan mesin hitung

**Files:**
- Create: `db/migrations/_replika_003_poin.sql`, `db/migrations/015_pelanggaran_sync.sql`, `src/lib/poin/hitung.ts`, `tests/poin-hitung.test.ts`
- Modify: `src/db/schema.ts`, `tests/helpers/db-uji.ts`, `scripts/setup-replika.mjs`, `db/migrations/README.md`

**Interfaces:**
- Produces: tabel Drizzle `pelanggaranPeraturan`, `sanksiPenghuni`, `auditLog`, `trPelanggaranSync`, dengan nama properti = nama kolom (kecuali `trPelanggaranSync`: `pelanggaranId`, `peristiwa`, `createdAt`).
- Produces: semua ekspor `hitung.ts` Ops, terutama `poinAktif(c: Catatan[], pada: string, berlakuSejak: string | null)`, `catatanDihitung`, `eskalasiUntuk`.

- [ ] **Step 1:** `git switch -c fitur/poin-sanksi`, lalu commit dokumen spec dan rencana ini.
- [ ] **Step 2:** Salin `../../kost-tiga-dara/src/lib/poin/hitung.ts` ke `src/lib/poin/hitung.ts` apa adanya, tambah satu baris komentar asal salinan. Salin `hitung.test.ts` ke `tests/poin-hitung.test.ts`, ubah hanya jalur import.
- [ ] **Step 3:** `npx vitest run tests/poin-hitung.test.ts` — Expected: PASS.
- [ ] **Step 4:** Tulis `_replika_003_poin.sql`: `pelanggaran_peraturan` (kolom 033 + semua `ADD COLUMN` di 040 dan 041), `sanksi_penghuni` (040 + `dipertahankan`), `audit_log` (001; lewati bila sudah ada di `_replika_000/001`). Daftarkan sebelum migrasi `tr_` di `db-uji.ts` dan `setup-replika.mjs`.
- [ ] **Step 5:** Migrasi 015: `CREATE TABLE IF NOT EXISTS tr_pelanggaran_sync (pelanggaran_id INTEGER NOT NULL, peristiwa TEXT NOT NULL CHECK (peristiwa IN ('baru','putusan')), created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP), PRIMARY KEY (pelanggaran_id, peristiwa));`. Daftarkan di `setup-replika.mjs` dan README (nomor berikutnya 016).
- [ ] **Step 6:** Tambah definisi tabel di `schema.ts` (tabel Ops di bagian "TABEL EXISTING"; perbarui komentar hak tulis di kepala bagian itu).
- [ ] **Step 7:** `npm run typecheck && npm test` — Expected: semua PASS (termasuk `cek-skema.test.ts`).
- [ ] **Step 8:** Commit `feat(poin): skema, replika tes, dan mesin hitung poin`.

### Task 2: Baca poin penghuni

**Files:**
- Create: `src/lib/poin/penghuni.ts`, `tests/poin-penghuni.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:

```ts
export type StatusCatatan = "bisa_banding" | "diproses" | "berlaku" | "banding_diterima" | "dibatalkan";
export type CatatanPenghuni = { id: number; tanggal: string; kode: string; nama: string; poin: number;
  deskripsi: string; adaBukti: boolean; status: StatusCatatan; batasBanding: string | null };
export type SanksiPenghuni = { id: number; nama: string; denda: number; jatuhTempo: string | null; status: string };
export type PoinPenghuni = { total: number; hangusBerikut: string | null; catatan: CatatanPenghuni[]; sanksi: SanksiPenghuni[] };
export function waktuWIB(sekarang?: Date): string;                  // 'YYYY-MM-DD HH:MM'
export function tambahJam(waktu: string, jam: number): string;       // jam boleh negatif
export function bacaParameter(): Promise<{ berlakuSejak: string; jamKeberatan: number }>;
export function getPoinPenghuni(idPenghuni: string, sekarang?: Date): Promise<PoinPenghuni | null>; // null = belum diberlakukan
export function getBuktiUrl(idPenghuni: string, id: number): Promise<string | null>; // hanya catatan yang tampil
```

Status, dicek berurutan: `void_pada` terisi → `dibatalkan`; status `dibatalkan` → `banding_diterima`; `berlaku` → `berlaku`; `keberatan_pada` terisi → `diproses`; lewat batas → `berlaku`; selain itu `bisa_banding` (hanya ini yang punya `batasBanding`). Poin aktif dihitung dari catatan yang tampil dengan status efektif; poin per baris = `poin + eskalasiUntuk(...)` bila ikut dihitung. Catatan diurutkan terbaru dulu.

- [ ] **Step 1:** Tulis tes (pola `buatDbUji` + `vi.mock("@/db")` seperti `tests/actions.test.ts`; `server-only` sudah di-stub). Jam uji: `new Date("2027-01-10T03:00:00Z")` (= `2027-01-10 10:00` WIB), `poin_berlaku_sejak = '2027-01-01'`.
  - `belum diberlakukan`: `poin_berlaku_sejak=''` → `null`.
  - `hanya yang tampil`: milik orang lain, belum diberitahu, status null, tanggal `2026-12-31` → semuanya tidak ada di `catatan`.
  - `status efektif`: diberitahu `2027-01-09 10:01` → `bisa_banding`, `batasBanding '2027-01-11 10:01'`, total 0; diberitahu `2027-01-08 10:00` → `berlaku`, total = poin; ada `keberatan_pada` → `diproses`, total 0.
  - `void`: berlaku + `void_pada` → `dibatalkan`, total 0.
  - `eskalasi`: dua R1 berlaku tanggal 03 dan 06 (poin 1, jendela 7, eskalasi 1) → total 3.
  - `tidak bocor`: `JSON.stringify(hasil)` tidak memuat nilai `saksi`, `dicatat_oleh`, `void_alasan`, maupun URL bukti.
- [ ] **Step 2:** `npx vitest run tests/poin-penghuni.test.ts` — Expected: FAIL (modul belum ada).
- [ ] **Step 3:** Implementasi. Pilih kolom secara eksplisit di query (jangan `select()` tanpa daftar kolom). Sanksi: `sanksi_penghuni` milik penghuni dengan `pelanggaran_id` di catatan yang tampil.
- [ ] **Step 4:** Tes PASS.
- [ ] **Step 5:** Commit `feat(poin): baca poin dan sanksi penghuni`.

### Task 3: Rute foto bukti

**Files:**
- Create: `src/app/api/pelanggaran/[id]/bukti/route.ts`, `tests/bukti-route.test.ts`

**Interfaces:**
- Consumes: `getBuktiUrl`, `ambilGambar(fileId)` dari `@/lib/storage`, `getPenghuniAktif`.
- Produces: `GET /api/pelanggaran/<id>/bukti`.

- [ ] **Step 1:** Tes (mock `@/lib/tenant`, `@/lib/storage`, `@/lib/poin/penghuni`, pola `tests/berkas-route.test.ts`): tanpa sesi → 403; `id` bukan angka → 400; `getBuktiUrl` null → 404; URL `https://drive.google.com/file/d/AbC_123-xyz99/view` → 200 dan `ambilGambar` dipanggil `"AbC_123-xyz99"`; URL host lain → 404 tanpa memanggil `ambilGambar`; mime `text/html` → 404; `ambilGambar` melempar → 404.
- [ ] **Step 2:** `npx vitest run tests/bukti-route.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Implementasi. ID dari path `/d/<id>` atau query `id`, host `drive.google.com`/`docs.google.com`. Mime yang diizinkan = `TIPE_DIIZINKAN`. Header `Cache-Control: private, no-store`, `Content-Disposition: inline`.
- [ ] **Step 4:** Tes PASS.
- [ ] **Step 5:** Commit `feat(poin): sajikan foto bukti hanya ke pemilik catatan`.

### Task 4: Ajukan banding

**Files:**
- Create: `src/app/kamar/poin/actions.ts`, `tests/banding.test.ts`

**Interfaces:**
- Consumes: `bacaParameter`, `waktuWIB`, `tambahJam`, `cobaPakai`, `kirimKePengelola`.
- Produces: `ajukanBanding(prev: BandingState, formData: FormData): Promise<BandingState>` dengan field `id`, `alasan`; `type BandingState = { error?: string; sukses?: boolean }`.

- [ ] **Step 1:** Tes:
  - sukses: kolom `keberatan_pada = waktuWIB()`, `keberatan_alasan` = teks yang di-trim, satu baris `audit_log` (role `penghuni`), Telegram memuat nama, kamar, kode.
  - ditolak tanpa mengubah baris: milik orang lain; belum diberitahu; lewat batas; void; status `berlaku`.
  - kirim kedua → error, alasan pertama tetap.
  - alasan 9 karakter dan 501 karakter → error.
  - percobaan ke-6 dalam satu jam → error rate limit.
- [ ] **Step 2:** `npx vitest run tests/banding.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Implementasi: satu `UPDATE ... RETURNING` dengan semua syarat di `WHERE` (`diberitahu_pada > tambahJam(kini, -jamKeberatan)`); nol baris → `"Catatan ini sudah tidak bisa dibanding. Muat ulang halaman."`. Rate limit `banding:<id_penghuni>`, 5 per 3600 detik. Audit: `module_id='pelanggaran-peraturan'`, `action='UPDATE'`, `status='sukses'`; gagal audit hanya di-log. `revalidatePath("/kamar/poin")` dan `"/kamar"`.
- [ ] **Step 4:** Tes PASS.
- [ ] **Step 5:** Commit `feat(poin): banding dari Teman Rara`.

### Task 5: Push

**Files:**
- Modify: `src/lib/jobs.ts`, `src/app/api/cron/harian/route.ts`, `tests/cron.test.ts`
- Create: `tests/jobs-pelanggaran.test.ts`

**Interfaces:**
- Consumes: Task 1 dan 2, `kirimKePenghuniBanyak`.
- Produces: `sinkronPelanggaran(sekarang?: Date): Promise<{ diperiksa: number; notifikasi_terkirim: number }>`.

Peristiwa `baru`: status `dicatat`, tidak void, tanpa keberatan, `diberitahu_pada > tambahJam(kini, -jam)`. Peristiwa `putusan`: ada `keberatan_pada`, status `berlaku`/`dibatalkan`, tidak void, `diputus_pada >= tambahJam(kini, -168)`. Keduanya mengikuti aturan "catatan tampil". Maksimal `MAKS_PER_PUTARAN`; sisip penjaga dulu, baru kirim.

| Peristiwa | Judul | Isi | url |
|---|---|---|---|
| baru | `Pelanggaran tercatat` | `<kode> <nama>. Banding bisa diajukan sampai <batas>.` | `/kamar/poin` |
| putusan `dibatalkan` | `Banding diterima` | `<kode> <nama> dibatalkan.` | `/kamar/poin` |
| putusan `berlaku` | `Banding ditolak` | `<kode> <nama> tetap berlaku.` | `/kamar/poin` |

- [ ] **Step 1:** Tes (mock `@/lib/push`): tiap baris tabel menghasilkan satu pesan dengan judul di atas; dijalankan dua kali → pengiriman kedua kosong; `poin_berlaku_sejak=''` → nol; diberitahu 49 jam lalu → nol; diputus 8 hari lalu → nol; `kirimKePenghuniBanyak` mengembalikan `terkirim: 0` → baris penjaga tetap ada.
- [ ] **Step 2:** `npx vitest run tests/jobs-pelanggaran.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Implementasi, lalu tambahkan sebagai job ketiga di rute cron dengan kunci hasil `sinkron_pelanggaran` dan nama gagal `sinkron pelanggaran`. Sesuaikan `tests/cron.test.ts`.
- [ ] **Step 4:** `npm test` — Expected: PASS.
- [ ] **Step 5:** Commit `feat(poin): push pelanggaran baru dan hasil banding`.

### Task 6: Halaman dan dokumentasi

**Files:**
- Create: `src/app/kamar/poin/page.tsx`, `src/app/kamar/poin/loading.tsx`, `src/components/form-banding.tsx`
- Modify: `src/app/kamar/page.tsx`, `docs/ARSITEKTUR.md`
- Test: `tests/poin-penghuni.test.ts`

**Interfaces:**
- Consumes: `getPoinPenghuni`, `ajukanBanding`, rute bukti.
- Produces: `ringkasPoin(idPenghuni: string): Promise<{ total: number } | null>` di `penghuni.ts`, mengembalikan `null` bila query gagal (error di-log).

- [ ] **Step 1:** Tes `ringkasPoin`: tabel `pelanggaran_peraturan` di-drop → `null`, tidak melempar. Jalankan — Expected: FAIL; implementasi; PASS.
- [ ] **Step 2:** Halaman `/kamar/poin`: urutan proteksi sama dengan `kamar/page.tsx` (`wajibMasuk`, `getSesiPenghuni`, redirect). Isi: total dan tanggal hangus terdekat; kartu per catatan (tanggal, kode, nama, poin, deskripsi, tautan `Lihat bukti`, label status); daftar sanksi (nama, denda, jatuh tempo, status). `null` atau kosong → `EmptyState`. Label: `Bisa dibanding sampai …`, `Banding diproses`, `Berlaku`, `Banding diterima`, `Dibatalkan`. Pakai token dan kelas yang sudah ada.
- [ ] **Step 3:** `FormBanding({ id }: { id: number })`: client component, tombol `Ajukan banding` membuka textarea (`minLength={10}`, `maxLength={500}`), `useActionState`, tombol nonaktif saat mengirim, pesan error dan sukses.
- [ ] **Step 4:** Kartu di `/kamar` (hanya bila `ringkasPoin` tidak `null`): `Poin Pelanggaran`, angka total, tautan ke `/kamar/poin`.
- [ ] **Step 5:** `ARSITEKTUR.md`: tambah dua kolom keberatan dan `INSERT audit_log` ke hak tulis; catat salinan `hitung.ts`; urutan migrasi sampai 015.
- [ ] **Step 6:** `npm run typecheck && npm run lint && npm test && npm run build` — Expected: semua lolos.
- [ ] **Step 7:** Cek di browser dengan replika lokal dan `DEV_BYPASS_AUTH=1` (`DATABASE_URL` harus `file:`): sisipkan satu catatan diberitahu, buka `/kamar` dan `/kamar/poin` di lebar 375 px dan desktop, ajukan banding, pastikan status jadi `Banding diproses`.
- [ ] **Step 8:** Commit `feat(poin): halaman poin, sanksi, dan banding penghuni`.

## Setelah selesai (dikerjakan user)

1. Pastikan migrasi 040 dan 041 Ops sudah jalan di produksi.
2. `node --env-file=.env scripts/migrasi.mjs db/migrations/015_pelanggaran_sync.sql --ya-ini-produksi`
3. Deploy, isi `poin_berlaku_sejak` di Aturan Poin.
4. Beri tahu admin: jangan tulis nama pelapor/saksi di deskripsi, tutup nama di tangkapan layar.
