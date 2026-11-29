# Masukan Anonim dari Pengelola: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pengelola tidak bisa melihat pengirim masukan (kecuali komplain Fasilitas Kamar), sementara penghuni tetap melihat riwayatnya.

**Architecture:** Masukan anonim disimpan di tabel baru tanpa identitas; pemiliknya dikenali lewat HMAC per baris yang kuncinya hanya ada di server Teman Rara. Komplain Fasilitas Kamar tetap di `tenant_complain`. Ops membaca dan menanggapi tabel anonim tanpa pernah mengirim kodenya ke browser.

**Tech Stack:** Next.js, Drizzle + libSQL/Turso, Web Crypto, Zod, Vitest (Teman Rara), `tsx --test` (Ops).

**Spec:** `docs/superpowers/specs/2026-11-29-masukan-anonim-design.md`

**Dua repo:** `TR` = `D:\Web App KTD\Teman Rara\teman-rara` (branch utama `master`), `OPS` = `D:\Web App KTD\kost-tiga-dara` (branch utama `main`). Task 1-6 di TR, Task 7-8 di OPS.

## Global Constraints

- Kerjakan di branch `feat/masukan-anonim` pada kedua repo. Push ke `master` TR langsung deploy.
- Jangan menjalankan migrasi atau skrip apa pun ke database produksi. Itu langkah Rilis, dilakukan setelah disetujui pengguna.
- OPS punya berkas tak terlacak `src/components/OtpVerification.tsx`. Jangan disentuh atau di-commit.
- Baris masukan anonim, notifikasi, dan log tidak boleh memuat `id_penghuni`, nama, atau nomor kamar.
- Jangan memasang `batasi()`/`tr_rate_limit` berkunci penghuni pada jalur anonim: baris dan jendela waktunya akan menunjuk pengirim.
- Fasilitas Kamar: `Listrik, Internet, AC, Furniture Kamar, Lainnya`. Fasilitas Umum: `Listrik, Air, Keamanan, Kebersihan, Pelayanan, Lainnya`.
- Nilai `category`: sama dengan subkategori, kecuali `Furniture Kamar` → `Fasilitas`, `Kebersihan` → `kebersihan`.
- Saran/Kritik: pilihan = `KATEGORI` sekarang, `kelompok` NULL, `subkategori` = `LABEL_KATEGORI[category]`.
- "Sebutkan lainnya": wajib 3-100 karakter hanya bila subkategori `Lainnya`, selain itu disimpan NULL.
- Rincian: field dan label sekarang, 10-2000 karakter.
- Kalimat persis: `Semua jenis feedback bersifat anonim kecuali pelaporan (komplain) dalam fasilitas kamar.`
- `ANONIM_SECRET` minimal 32 karakter; Worker secret, tidak masuk repo.
- Komentar kode minimal. Tanpa dependency baru.

## Review Focus

1. Client mengirim pasangan palsu (`Fasilitas Kamar` + `Air`) atau tanpa `kelompok` pada Komplain: ditolak, tidak ada baris tersimpan. (Task 3)
2. Komplain anonim dikirim bersama foto: foto tidak diunggah ke Drive sama sekali. (Task 3)
3. `ANONIM_SECRET` kosong atau pendek: kirim anonim ditolak dengan pesan, halaman riwayat tetap terbuka. (Task 2, 4)
4. Penghuni lain mengirim id masukan anonim untuk dibatalkan: ditolak, status tidak berubah. (Task 4)
5. Admin Ops mengedit kategori pengaduan: `kelompok`/`subkategori` tidak boleh tertinggal bertentangan dengan `category`. (Task 7)

---

### Task 1: Migrasi 013 dan skema (TR)

**Files:**
- Create: `db/migrations/013_masukan_anonim.sql`, `tests/migrasi-013.test.ts`
- Modify: `src/db/schema.ts`, `scripts/setup-replika.mjs` (tambah 013 setelah 012), `scripts/migrasi.mjs`, `db/migrations/README.md` (baris 013, nomor berikutnya 014)

**Interfaces — Produces** (di `schema.ts`):
- `trMasukanAnonim`: `id`, `kode_samaran`, `jenis`, `category`, `kelompok`, `subkategori`, `kategori_lainnya`, `judul`, `isi`, `periode`, `status`, `response_note`, `responded_by`, `responded_at`
- `trFeedbackPartisipasi`: `id_penghuni`, `periode`
- `trFeedbackAnonim`: `id` (`$defaultFn(() => crypto.randomUUID())`), `periode`, `rating`, `komentar`
- `tenantComplain` bertambah `kelompok`, `subkategori`, `kategori_lainnya` (nullable)

- [ ] **Step 1:** `git switch -c feat/masukan-anonim`
- [ ] **Step 2: Tes gagal** di `tests/migrasi-013.test.ts`, memakai `buatDbUji()`:
  - `tabel anonim WITHOUT ROWID`: untuk `tr_masukan_anonim`, `tr_feedback_anonim`, `tr_feedback_partisipasi`, `tr_exit_survey`, `sql` di `sqlite_master` cocok `/WITHOUT ROWID/i`.
  - `masukan anonim tanpa kolom identitas`: tidak ada nama kolom di `PRAGMA table_info(tr_masukan_anonim)` yang cocok `/penghuni|nama|kamar|created|reported/i`; hal sama untuk `tr_feedback_anonim`.
  - `tenant_complain punya tiga kolom baru`.
  - `rebuild exit survey menyalin baris`: pada DB file sementara, jalankan DDL `tr_exit_survey` dari 012, sisipkan 2 baris, jalankan hanya statement exit survey dari 013; hasil tetap 2 baris dengan `id` yang sama.
- [ ] **Step 3:** `npx vitest run tests/migrasi-013.test.ts` → FAIL.
- [ ] **Step 4: Tulis migrasi.** Tiga tabel baru `WITHOUT ROWID`. Pada `tr_masukan_anonim`: `id` PK; `CHECK(jenis IN ('Komplain','Saran','Kritik'))`; `CHECK(category IN (...9 nilai tenant_complain...))`; `status` default `'Menunggu'`; `kelompok`, `kategori_lainnya`, `response_*` nullable; sisanya NOT NULL. `tr_feedback_anonim.rating` `CHECK BETWEEN 1 AND 5`; `tr_feedback_partisipasi` PK `(id_penghuni, periode)` dengan FK `occupancy_history`. Exit survey: `tr_exit_survey_baru` (kolom dan CHECK persis 012, `WITHOUT ROWID`) → `INSERT ... SELECT` dengan nama kolom → `DROP` → `RENAME`. Terakhir tiga `ALTER TABLE tenant_complain ADD COLUMN ... TEXT`. File tanpa `BEGIN`/`COMMIT` (pemecah statement tes menjalankannya satu per satu).
- [ ] **Step 5:** Di `scripts/migrasi.mjs` bungkus eksekusi: `executeMultiple("BEGIN;\n" + sql + "\nCOMMIT;")`, supaya gagal di tengah tidak menyisakan rebuild setengah jadi. Hapus klaim "semua aman diulang" dari komentar kepala; 013 sengaja gagal utuh bila diulang. Tambahkan tiga tabel baru ke `TABEL`.
- [ ] **Step 6:** `npx vitest run` dan `npm run typecheck` → PASS. Uji `migrasi.mjs` pada database file kosong hasil `setup-replika` tanpa 013: jalan pertama sukses, jalan kedua gagal dan jumlah baris `tr_exit_survey` tetap.
- [ ] **Step 7: Commit** `feat(db): migrasi 013 tabel masukan anonim`

### Task 2: Aturan kategori dan kode samaran (TR)

**Files:**
- Modify: `src/lib/kategori.ts`
- Create: `src/lib/anonim.ts`, `tests/anonim.test.ts`
- Modify: `README.md` / `.env.example` bila ada (nama variabel `ANONIM_SECRET`, tanpa nilai)

**Interfaces — Produces:**
```ts
// kategori.ts (aman dipakai klien)
export const KELOMPOK = ["Fasilitas Umum", "Fasilitas Kamar"] as const;
export type Kelompok = (typeof KELOMPOK)[number];
export const SUBKATEGORI: Record<Kelompok, readonly string[]>;
export function keCategory(subkategori: string): Kategori | null;
export function beridentitas(jenis: JenisMasukan, kelompok: Kelompok | null, subkategori: string): boolean;
export function teksKategori(r: { kelompok?: string | null; subkategori?: string | null; kategori_lainnya?: string | null; category: string }): string;
export const KALIMAT_ANONIM: string;
// anonim.ts (server-only)
export function anonimSiap(): boolean;
export async function kodeSamaran(idPenghuni: string, idMasukan: string): Promise<string>; // throw bila !anonimSiap()
export function pesanAman(e: unknown): string;
```

- [ ] **Step 1: Tes gagal** `tests/anonim.test.ts`:
  - `beridentitas`: true untuk setiap `SUBKATEGORI["Fasilitas Kamar"]` dengan `Komplain`; false untuk setiap subkategori Umum; false untuk `Saran`/`Kritik` apa pun; false untuk `("Komplain","Fasilitas Kamar","Air")`.
  - `keCategory("Furniture Kamar") === "Fasilitas"`, `keCategory("Kebersihan") === "kebersihan"`, `keCategory("Perabot") === null`.
  - `teksKategori({kelompok:"Fasilitas Kamar",subkategori:"Lainnya",kategori_lainnya:"gorden",category:"Lainnya"}) === "Fasilitas Kamar · Lainnya: gorden"`; baris lama `{category:"kebersihan"}` → `"Kebersihan"`.
  - `kodeSamaran`: 64 heksadesimal; stabil untuk input sama; beda bila `idMasukan` atau `idPenghuni` beda; reject bila secret kosong atau 31 karakter.
  - `pesanAman(new DrizzleQueryError("insert ...", ["RAHASIA"], new Error("SQLITE_CONSTRAINT")))` memuat `SQLITE_CONSTRAINT` dan tidak memuat `RAHASIA`; `pesanAman(new Error("x RAHASIA"))` tanpa `cause` mengembalikan `"Error"`.
- [ ] **Step 2:** `npx vitest run tests/anonim.test.ts` → FAIL.
- [ ] **Step 3: Implementasi.** `kodeSamaran` = HMAC-SHA256 Web Crypto atas `idPenghuni + ":" + idMasukan`, secret dari `process.env.ANONIM_SECRET` dibaca saat dipanggil. Bila `cause` tidak ada, `pesanAman` hanya mengembalikan `name`.
- [ ] **Step 4:** Tes PASS.
- [ ] **Step 5: Commit** `feat: aturan anonim dan kode samaran`

### Task 3: Pengiriman masukan (TR)

**Files:** Modify `src/app/pengaduan/actions.ts`, `tests/actions.test.ts`

**Interfaces:**
- Consumes: Task 1, 2.
- Produces: field FormData `jenis`, `kelompok` (Komplain saja), `subkategori`, `kategori_lainnya`, `title`, `description`, `foto`. Field `category` dihapus; server menurunkannya (`keCategory` untuk Komplain; untuk Saran/Kritik `subkategori` harus salah satu nilai `LABEL_KATEGORI`).

- [ ] **Step 1: Ubah/tambah tes** (`vi.stubEnv("ANONIM_SECRET", "x".repeat(32))`; jadikan mock `simpanGambar` sebuah `vi.fn` agar bisa diperiksa):
  - Kamar + `Furniture Kamar`: redirect ke `/pengaduan/CMP-...`; baris `tenant_complain` punya `category="Fasilitas"`, `kelompok="Fasilitas Kamar"`, `subkategori="Furniture Kamar"`; foto tersimpan; Telegram memuat nama dan kamar.
  - Umum + `Air`, dengan 1 foto: redirect `/pengaduan?terkirim=1`; `simpanGambar` tidak dipanggil; `tenant_complain` tidak bertambah; 1 baris `trMasukanAnonim`; `JSON.stringify(baris)` dan semua teks Telegram tidak memuat id penghuni, nama, atau `Kamar 2x`; Telegram memuat `Komplain anonim baru` dan judul. Pakai id/nama unik (`"ZZRAHASIA"`) agar pemeriksaan bermakna.
  - Saran dan Kritik: masuk `trMasukanAnonim` (`kelompok` null), tabel `feedback` tidak bertambah, `telegram` tidak dipanggil.
  - Ditolak tanpa baris tersimpan di kedua tabel: `("Fasilitas Kamar","Air")`; Komplain tanpa `kelompok`; `Lainnya` dengan teks `"  "`.
  - `Air` dengan `kategori_lainnya="sisa isian"` → tersimpan NULL.
  - Kamar + `Lainnya` + `"gorden"` → `tenant_complain.kategori_lainnya="gorden"`.
  - `ANONIM_SECRET=""`: komplain Umum mengembalikan `error`, tidak tersimpan; komplain Kamar tetap berhasil.
- [ ] **Step 2:** `npx vitest run tests/actions.test.ts` → FAIL.
- [ ] **Step 3: Implementasi** cabang anonim: `id = "ANM-" + crypto.randomUUID()`, `periode = hariIniWIB().slice(0,7)`, `kode_samaran = await kodeSamaran(...)`, keluar sebelum blok foto. Telegram hanya untuk Komplain: `title: \`Komplain anonim baru [${teksKategori(baris)}]\``, `body: judul`. Cabang beridentitas mengisi tiga kolom baru. Semua `catch` simpan mencatat `pesanAman(e)`.
- [ ] **Step 4:** Tes PASS.
- [ ] **Step 5: Commit** `feat(pengaduan): masukan anonim disimpan tanpa identitas`

### Task 4: Riwayat dan pembatalan (TR)

**Files:**
- Modify: `src/lib/request.ts`, `src/app/pengaduan/actions.ts`, `src/app/pengaduan/page.tsx`, `src/app/pengaduan/[id]/page.tsx`, `src/components/tombol-batal-pengaduan.tsx`, `tests/actions.test.ts`

**Interfaces — Produces:**
- `getMasukanAnonim(idPenghuni: string)`: baris milik penghuni tanpa `kode_samaran`; `[]` bila `!anonimSiap()`.
- `batalkanMasukanAnonim(_prev: BatalState, formData: FormData /* id */): Promise<BatalState>`
- `TombolBatalPengaduan` menerima `{ id: string; aksi: typeof batalkanPengaduan; namaField: "id" | "id_complain" }`.
- `getDaftarPengaduan` dan `getPengaduan` juga mengembalikan tiga kolom baru.

- [ ] **Step 1: Tes gagal:** A dan B masing-masing kirim masukan anonim → `getMasukanAnonim("A")` hanya milik A dan objeknya tanpa `kode_samaran`; B membatalkan id milik A → `error`, status tetap `Menunggu`; A membatalkan → `Dibatalkan`; batal saat status `Diproses` → `error`; secret kosong → `getMasukanAnonim` = `[]`.
- [ ] **Step 2:** Jalankan → FAIL.
- [ ] **Step 3: Implementasi.** Baca semua baris, `Promise.all` hitung kode, saring yang cocok, urutkan `periode` menurun. Beri komentar `ponytail:` batas beberapa ribu baris, lalu batasi per periode. Pembatalan: ambil baris by id, cocokkan kode, `UPDATE ... WHERE id = ? AND status = 'Menunggu'`.
- [ ] **Step 4: Halaman.** Kartu anonim (tidak bisa diklik) berisi label "Anonim", jenis, `teksKategori`, `StatusPengaduan`, judul, isi, bulan, tanggapan bila ada, tombol batal saat Menunggu. Bagian "Saran & Kritik" lama tetap. `EmptyState` hanya bila ketiga daftar kosong. Daftar dan detail beridentitas memakai `teksKategori`.
- [ ] **Step 5:** `npx vitest run` dan `npm run typecheck` → PASS.
- [ ] **Step 6: Commit** `feat(pengaduan): riwayat masukan anonim`

### Task 5: Form dan kalimat anonim (TR)

**Files:**
- Create: `src/components/kalimat-anonim.tsx` (menampilkan `KALIMAT_ANONIM`)
- Modify: `src/components/form-pengaduan.tsx`, `src/components/kartu-feedback-rutin.tsx`, `src/components/exit-survey-fields.tsx`

- [ ] **Step 1: Form.** Komplain: tombol Kategori (`KELOMPOK`) lalu Subkategori; Saran/Kritik: pilihan seperti sekarang, nilainya label. Ganti jenis atau kategori mereset subkategori. Tidak ada pilihan awal yang beridentitas: default `Fasilitas Umum`. Input `kategori_lainnya` dirender hanya saat `Lainnya`, `required minLength={3} maxLength={100}`, label "Sebutkan lainnya".
- [ ] **Step 2:** Di bawah subkategori: `beridentitas(...)` ? "Nama dan kamar kamu disertakan" : "Anonim". Saat anonim tampil "Jangan tulis nama atau nomor kamar. Sebutkan lokasi masalahnya, misalnya kamar mandi lantai 2." dan blok foto disembunyikan serta tidak dikirim. Placeholder rincian anonim tidak berubah dari yang sekarang. Tombol: "Simpan Pengaduan" hanya untuk beridentitas, selainnya `Kirim ${jenis}`.
- [ ] **Step 3:** Pasang `<KalimatAnonim />` di ketiga komponen. Di exit survey, kalimat ini menggantikan paragraf "Survei ini anonim. …".
- [ ] **Step 4:** `npm run typecheck && npm run lint` → PASS.
- [ ] **Step 5: Verifikasi di browser** pada replika lokal (`.env` harus menunjuk `file:`; bila tidak, berhenti dan tanya pengguna). Viewport mobile dan desktop: ganti kategori, field Lainnya muncul/hilang, foto hilang saat anonim, kalimat tampil. Bila halaman butuh login yang tidak tersedia, laporkan sebagai belum diverifikasi.
- [ ] **Step 6: Commit** `feat(ui): kategori fasilitas dan keterangan anonim`

### Task 6: Feedback bulanan dan log checkout (TR)

**Files:** Modify `src/app/feedback/actions.ts`, `src/lib/feedback-rutin.ts`, `src/app/pengajuan/checkout/actions.ts`, `tests/actions.test.ts`

- [ ] **Step 1: Tes:** setelah kirim, 1 baris `trFeedbackPartisipasi`, 1 baris `trFeedbackAnonim` (kunci objek tidak cocok `/penghuni|created/i`), `trFeedbackRutin` kosong; kiriman kedua ditolak "sudah mengisi" dan jawaban tetap 1; penghuni dengan baris **lama** di `trFeedbackRutin` bulan ini juga ditolak dan `sudahIsiFeedbackBulanIni` = true. Exit survey: `console.error` (spy) saat insert gagal tidak memuat teks jawaban.
- [ ] **Step 2:** Jalankan → FAIL.
- [ ] **Step 3: Implementasi** dalam satu `db.transaction`: sisipkan partisipasi `onConflictDoNothing().returning()`; bila kosong, jangan sisipkan jawaban. Cek tabel lama lewat `sudahIsiFeedbackBulanIni` sebelum transaksi. Ganti `console.error(..., e)` di checkout (simpan dan batal) dengan `pesanAman(e)`.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run lint` → PASS.
- [ ] **Step 5: Commit** `feat: feedback bulanan anonim, log tanpa isi query`

### Task 7: Kategori yang sama di Ops (OPS)

**Files:**
- Create: `src/lib/kategori-pengaduan.ts`, `src/lib/kategori-pengaduan.test.ts`
- Modify: `src/lib/modules/registry.ts` (modul `feedback`), `src/lib/modules/handlers/feedback.ts`, `src/lib/modules/edit.ts` (`feedbackEdit`), `src/app/api/ops/pengaduan/route.ts`, `src/components/PengaduanPanel.tsx`, `db/schema/` (salinan DDL: `037_masukan_anonim.sql`, hanya komentar yang menunjuk migrasi 013 TR sebagai sumber, supaya tidak diterapkan dua kali)

**Interfaces — Produces** (salinan Task 2, beri komentar "WAJIB sama dengan teman-rara/src/lib/kategori.ts"): `KELOMPOK`, `SUBKATEGORI`, `keCategory`, `teksKategori`, dan
```ts
export function susunKategori(values: Record<string, unknown>, jenis: string):
  { category: string; kelompok: string | null; subkategori: string; kategori_lainnya: string | null }; // throw Error berbahasa Indonesia
```
Field form: `kelompok` (showIf `kategoriFeedback`=Komplain), `subKamar` / `subUmum` (showIf `kelompok`), `kategoriTerkait` (showIf `kategoriFeedback` in Saran, Kritik), lalu `lainnyaKamar` / `lainnyaUmum` / `lainnyaMasukan` (showIf subnya = Lainnya). Urutan itu wajib: `DynamicForm` mereset field turunan dalam satu lintasan.

- [ ] **Step 1:** `git switch -c feat/masukan-anonim`
- [ ] **Step 2: Tes gagal** (`node:test`): `susunKategori` untuk Furniture Kamar → `category "Fasilitas"`; pasangan tidak sah throw; Lainnya tanpa teks throw; field sisa dari cabang lain diabaikan (mis. `kelompok="Fasilitas Umum"` dengan `subKamar="AC"` terisi → hasil dari `subUmum`); Saran → `kelompok null`. `teksKategori` memberi hasil sama dengan contoh Task 2.
- [ ] **Step 3:** `npx tsx --test src/lib/kategori-pengaduan.test.ts` → FAIL, implementasi, → PASS.
- [ ] **Step 4:** `submitFeedback` dan `feedbackEdit.save` memakai `susunKategori` dan menulis `category` beserta tiga kolom sekaligus (UPDATE `cmp-` selalu menimpa keempatnya). `list` mengisi field form dari kolom tersimpan; untuk baris lama tanpa `subkategori`, field kategori dikosongkan agar admin memilih ulang saat mengedit. Entri `fb-` (tabel `feedback`) tetap memakai `kategoriTerkait` dan SQL lamanya.
- [ ] **Step 5:** Panel dan GET pengaduan mengirim `teksKategori(...)` sebagai `kategori`. PATCH: aturan Maintenance tetap berbasis `category`; teks `alasan` memakai `teksKategori`.
- [ ] **Step 6:** `npm run typecheck` → PASS. **Commit** `feat(pengaduan): kategori sama dengan Teman Rara`

### Task 8: Masukan Anonim di Ops (OPS)

**Files:**
- Create: `src/lib/masukan-anonim-db.ts`, `src/lib/masukan-anonim-db.test.ts`, `src/app/api/ops/masukan-anonim/route.ts`
- Modify: `src/components/PengaduanPanel.tsx`, `src/components/ModulePanel.tsx`, `src/components/PendingAnnouncement.tsx`, `src/lib/laporan-bulanan/builders/admin.ts`, tes builder terkait

**Interfaces — Produces** (klien libSQL sebagai parameter, pola `kamar-maintenance-db.ts`):
```ts
export async function daftarMasukanAnonim(db: Client, semua: boolean): Promise<MasukanAnonim[]>; // tanpa kode_samaran, SELECT dengan daftar kolom eksplisit
export async function tanggapiMasukanAnonim(db: Client, p: { id: string; status: string; tanggapan: string; oleh: string }): Promise<boolean>;
export async function komplainAnonimUntukLaporan(db: Client, bulan: { dari: string; sampai: string }): Promise<FeedbackMentah[]>;
```
`FeedbackMentah` bertambah `tanpaTanggal?: boolean`.

- [ ] **Step 1: Tes gagal** dengan libSQL in-memory dan DDL tabel dari migrasi 013 (disalin sebagai konstanta tes): hasil daftar tanpa `kode_samaran`; filter default hanya status terbuka; `tanggapi` mengisi status, tanggapan, `responded_by`, `responded_at` dan `false` untuk id tak ada; laporan hanya `jenis='Komplain'`, `kamar '-'`, `tanpaTanggal true`. Pada tes builder: entri `tanpaTanggal` ikut `total` dan lampiran (tanggal ditulis sebagai bulan), tetapi tidak masuk grafik mingguan, supaya tidak menumpuk di minggu pertama.
- [ ] **Step 2:** `npx tsx --test src/lib/masukan-anonim-db.test.ts` dan `npm run test:laporan` → FAIL.
- [ ] **Step 3: Implementasi** library dan perubahan builder; `ambilKinerjaAdmin` menggabungkan kedua sumber.
- [ ] **Step 4: Route** GET/PATCH dengan `gate()` yang sama (`canAccess(role,'feedback')`), validasi sama dengan pengaduan (status baku, tanggapan ≤2000, wajib saat Selesai/Dibatalkan). Audit log berisi id, status, tanggapan saja. Tidak ada pemanggilan Maintenance. PATCH pada baris yang sudah `Dibatalkan` oleh penghuni ditolak.
- [ ] **Step 5: UI.** `PengaduanPanel` menerima `anonim?: boolean`: endpoint, judul "Masukan Anonim", sembunyikan nama dan foto, tampilkan jenis, bulan, dan teks "Penghuni bisa membaca tanggapan di aplikasi." (tanpa janji notifikasi). `ModulePanel` merender keduanya untuk `feedback`.
- [ ] **Step 6:** `PendingAnnouncement` menambah hitungan komplain anonim terbuka dalam query yang tahan bila tabel belum ada.
- [ ] **Step 7:** `npm run typecheck`, kedua perintah tes, dan `npm run build` → PASS. **Commit** `feat(pengaduan): tanggapi masukan anonim`

---

## Rilis (manual, tiap langkah menunggu persetujuan pengguna)

Syarat sebelum langkah 2 (migrasi 013):

- Cek produksi, hanya baca:
  - `SELECT COUNT(*) FROM tr_exit_survey WHERE id IS NULL` hasilnya harus 0.
  - `PRAGMA table_info(tr_exit_survey)` harus sama dengan 012.
  - `PRAGMA table_info(tenant_complain)` belum boleh punya `kelompok`, `subkategori`, `kategori_lainnya`.
  - Daftar trigger, view, dan index: `SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('trigger','view','index')`. Periksa yang menyangkut `tr_exit_survey` (rebuild menghapus trigger dan index tabel lama) dan `tenant_complain`.
  - `PRAGMA quick_check` hasilnya `ok`.
  - Catat jumlah baris `tr_exit_survey`, `tenant_complain`, `tr_feedback_rutin`.
- Uji coba 013 pada salinan produksi (branch Turso, atau cadangan yang dimuat ke database `file:`).
- Setelah migrasi (di salinan, lalu di produksi), bandingkan jumlah baris dengan catatan. Harus sama.

Syarat sebelum langkah 4 (merge OPS): typecheck bersih, dan preview build Vercel berhasil tanpa menulis ke database produksi.

Syarat sebelum langkah 5: pastikan `ANONIM_SECRET` sampai ke Worker (cek `npx wrangler secret list`; kiriman anonim di langkah 6 membuktikan nilainya terbaca).

1. Cadangkan database produksi (`OPS/scripts/backup-turso.ts`). Simpan cadangan di tempat yang tidak bisa diakses pengelola.
2. Jalankan migrasi 013: `node --env-file=.env scripts/migrasi.mjs db/migrations/013_masukan_anonim.sql --ya-ini-produksi`, lalu `npm run db:cek-skema`.
3. Pasang kunci: `npx wrangler secret put ANONIM_SECRET` (nilai acak ≥32 karakter, dimasukkan pengguna sendiri; simpan cadangannya di tempat yang tidak diakses pengelola).
4. Merge dan deploy OPS.
5. Merge TR ke `master` (otomatis deploy).
6. Uji tiap jalur di produksi bersama pengguna:
   - Komplain Fasilitas Kamar: tersimpan dengan nama dan kamar.
   - Komplain Fasilitas Umum: pesan Telegram masuk tanpa nama dan kamar.
   - Saran: tidak ada pesan Telegram.
   - Pembatalan masukan anonim oleh pengirimnya.
   - Tanggapan pengelola dari Ops terlihat di riwayat penghuni.
   - Feedback bulanan.

Rollback: membalikkan (revert) salah satu aplikasi aman di skema baru, skema tidak perlu dikembalikan. Selama Ops dibalikkan tetapi Teman Rara belum, masukan anonim tetap tersimpan namun tidak tampil di Ops.

Data lama yang masih beridentitas tidak diubah oleh rencana ini.
