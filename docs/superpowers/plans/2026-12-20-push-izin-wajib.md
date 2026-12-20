# Izin Push Wajib dan Pengiriman Terbagi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Semua penghuni wajib mengizinkan push di perangkatnya untuk memakai halaman penghuni, dan pengiriman ke banyak perangkat muat di batas Workers Free (CPU 10 ms, 50 permintaan keluar per proses).

**Architecture:** Pengirim push dipecah menjadi kelompok kecil yang dikirim paralel lewat binding `WORKER_SELF_REFERENCE` ke rute `/api/push/lot` (tiap kelompok = proses sendiri dengan jatah CPU sendiri). Cron mengumpulkan pesan lebih dulu lalu mengirim sekaligus, dengan batas per putaran. Gerbang klien membungkus halaman penghuni dan hanya aktif bila variabel Worker `GERBANG_PUSH` bernilai `1`.

**Tech Stack:** Next.js 16 + OpenNext Cloudflare, Drizzle + libSQL, `@block65/webcrypto-web-push`, Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-push-per-perangkat-design.md`

## Global Constraints

- Cabang kerja: `feat/push-wajib`, dibuat dari `fix/tata-letak-kamar-profil` (keduanya mengubah `src/app/profil/page.tsx`). Jangan push dan jangan deploy.
- Tanpa migrasi database, tanpa dependency baru, tanpa perubahan di repo Ops.
- `.env` dan `.env.local` menunjuk database **produksi**. Jangan menjalankan skrip, `next dev`, atau apa pun yang memuatnya. Tes memakai `buatDbUji()`. Uji lokal hanya lewat `.claude/launch.json` konfigurasi `teman-rara-uji` (`.env.uji.local`, database `file:`).
- `kirimKePenghuni`, `kirimKeSemua`, dan `kirimKePenghuniBanyak` **tidak** membaca `tr_notification_preference.push_enabled` dan tidak menyaring perangkat. Kolom dan barisnya dibiarkan.
- Ukuran kelompok: `K = 3`, bawaan konstanta `PUSH_PER_LOT_BAWAAN = 3`, diganti lewat variabel `PUSH_PER_LOT` (bilangan bulat 1-10, selain itu bawaan).
- Rute `POST /api/push/lot`: dijaga `Bearer ${CRON_SECRET}` memakai `cocokSecret`; maksimal **10** entri per permintaan.
- Cron: maksimal **10** pengingat dan **10** perubahan pengaduan per putaran.
- Saklar gerbang: aktif hanya bila `process.env.GERBANG_PUSH === "1"`.
- Teks persis:
  - iOS (belum dibuka dari ikon): `Untuk perangkat iOS, tambahkan Teman Rara ke Layar Utama/Home Screen`
  - Android: `Gunakan Chrome dan jangan buka dari dalam WhatsApp atau Instagram.`
  - Ditolak: `Izin notifikasi ditolak. Ubah di pengaturan peramban atau perangkat, lalu muat ulang.`
  - Tidak didukung: `Perangkat atau peramban ini belum mendukung notifikasi. Buka dengan Chrome atau Safari.`
  - Tombol: `Aktifkan notifikasi`; status aktif: `Notifikasi aktif di perangkat ini`
- Komentar kode minimal; Bahasa Indonesia untuk teks tampilan dan nama baru yang bersifat domain.
- Akhiri pesan commit dengan `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Rute lot menerima rahasia salah, tanpa rahasia, atau lebih dari 10 entri: harus menolak (401 / 400) tanpa mengirim apa pun. (Task 2)
2. Satu kelompok gagal (binding melempar galat atau membalas bukan 2xx): diulang sekali; bila tetap gagal dihitung `gagal` dan kelompok lain tidak terpengaruh. (Task 1)
3. Lebih dari 10 pengingat jatuh tempo pada hari yang sama: putaran pertama memproses 10, putaran kedua sisanya, putaran ketiga tidak ada; tidak ada yang terkirim dobel. (Task 3)
4. Pendaftaran perangkat dari pengunjung tanpa sesi pada endpoint yang sudah tertaut ke penghuni tidak boleh melepas tautan. (Task 4)
5. `GERBANG_PUSH` tidak ada atau bukan `1`, atau pengguna bukan penghuni aktif (mis. penghuni yang sewanya berakhir): halaman tampil tanpa layar gerbang. (Task 6)

---

### Task 1: Pengirim terbagi di `push.ts`

**Files:**
- Modify: `src/lib/push.ts`
- Create: `tests/push.test.ts`

**Interfaces — Produces:**
```ts
export type IsiNotifikasi = { title: string; body: string; url?: string };            // sudah ada
export type TujuanPush = { endpoint: string; p256dh: string; auth: string };
export type PesanPush = { langganan: TujuanPush; isi: IsiNotifikasi };
export type HasilLot = { terkirim: number; mati: string[] };
export const PUSH_PER_LOT_BAWAAN = 3;
export function ukuranLot(): number;                                                  // baca PUSH_PER_LOT
export async function kirimLot(daftar: PesanPush[]): Promise<HasilLot>;               // tanpa DB; buildPushPayload + fetch ke layanan push
export async function kirimTerbagi(daftar: PesanPush[]): Promise<{ terkirim: number; kedaluwarsa: number; gagal: number }>;
export async function kirimKeSemua(isi: IsiNotifikasi): Promise<{ terkirim: number; kedaluwarsa: number; gagal: number }>;
export async function kirimKePenghuni(idPenghuni: string, isi: IsiNotifikasi): Promise<{ terkirim: number }>;
export async function kirimKePenghuniBanyak(pesan: { id_penghuni: string; isi: IsiNotifikasi }[]): Promise<{ terkirim: number }>;
```
`kirimKePengelola` tidak berubah.

- [ ] **Step 0: Siapkan cabang.** `git switch -c feat/push-wajib` dari `fix/tata-letak-kamar-profil`, lalu commit kedua dokumen: `git add docs/superpowers/specs/2026-12-20-push-per-perangkat-design.md docs/superpowers/plans/2026-12-20-push-izin-wajib.md` dengan pesan `docs: desain dan rencana izin push wajib`.
- [ ] **Step 1: Tes gagal** di `tests/push.test.ts`. Setup: `vi.stubEnv` mengisi `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET="rahasia"`; `vi.resetModules()` lalu impor dinamis `@/lib/push` setelah env diset; `vi.mock("@block65/webcrypto-web-push", () => ({ buildPushPayload: vi.fn(async () => ({ method: "POST", headers: {}, body: "x" })) }))`; `vi.stubGlobal("fetch", pushFetch)` untuk layanan push; `vi.mock("@/db", ...)` memakai `buatDbUji()` (pola `tests/actions.test.ts`); `vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => { if (!binding.ada) throw new Error("di luar konteks"); return { env: { WORKER_SELF_REFERENCE: { fetch: binding.fetch } } }; } }))` dengan `binding` dari `vi.hoisted`. Siapkan helper yang menyisipkan penghuni dan langganan ke DB uji. Kasus:
  - `kirimTerbagi` dengan 3 perangkat dan binding tersedia: `binding.fetch` tidak dipanggil, `pushFetch` dipanggil 3 kali, hasil `terkirim: 3`.
  - 7 perangkat, binding tersedia, `binding.fetch` meniru rute dengan memanggil `kirimLot` langsung: `binding.fetch` dipanggil 3 kali (isi 3, 3, 1), URL `https://self/api/push/lot`, header `authorization: "Bearer rahasia"`, hasil `terkirim: 7`.
  - Kelompok yang membalas 500 pada percobaan pertama dan 200 pada kedua: dipanggil 2 kali untuk kelompok itu, `terkirim` mencakupnya, `gagal: 0`.
  - Kelompok yang gagal dua kali (binding melempar): `gagal` = jumlah entri kelompok itu; kelompok lain tetap terkirim.
  - Binding tidak tersedia (`binding.ada = false`) dengan 7 perangkat: semua dikirim berurutan tanpa memanggil binding, `terkirim: 7`.
  - Respons push 410 pada satu endpoint: baris langganan itu mendapat `deleted_at` melalui satu `UPDATE`, `kedaluwarsa: 1`.
  - `PUSH_PER_LOT="5"` mengubah ukuran kelompok; `"0"`, `"abc"`, `"11"` memakai bawaan 3 (`ukuranLot()`).
  - `kirimKeSemua` mengirim ke semua langganan aktif dan melewati yang `deleted_at` terisi.
  - `kirimKePenghuni` tetap mengirim ke perangkat penghuni walau ada baris `tr_notification_preference` dengan `push_enabled = 0`.
  - `kirimKePenghuniBanyak` dengan 2 penghuni (isi berbeda, satu punya 2 perangkat): `buildPushPayload` dipanggil dengan isi yang sesuai penghuninya, dan DB hanya dikueri satu kali untuk langganan (spy pada kueri tidak diperlukan; cukup periksa hasil `terkirim: 3`).
- [ ] **Step 2:** `npx vitest run tests/push.test.ts` → FAIL.
- [ ] **Step 3: Implementasi.** `kirimLot`: per entri `buildPushPayload({ data: JSON.stringify(isi), options: { ttl: 86400 } }, { endpoint, expirationTime: null, keys: { p256dh, auth } }, vapid)` lalu `fetch(endpoint, req)`; 404/410 masuk `mati`; galat dicatat `console.error("[push] gagal", host, pesan)` seperti sekarang. `kirimTerbagi`: ambil binding lewat fungsi privat `bindingDiri()` yang membungkus `getCloudflareContext()` dalam try/catch dan meng-cast env ke `{ WORKER_SELF_REFERENCE?: { fetch: typeof fetch } }` (cast wajib: `cloudflare-env.d.ts` tidak ada di git sehingga CI tidak mengenal properti itu); pecah per `ukuranLot()`; kirim semua kelompok paralel dengan `Promise.allSettled`, ulang sekali yang gagal; kumpulkan `mati` dan lakukan satu `UPDATE ... deleted_at` bila tidak kosong. `kirimKeSemua`, `kirimKePenghuni`, `kirimKePenghuniBanyak` hanya mengambil langganan aktif dari DB lalu memanggil `kirimTerbagi`; hapus pembacaan `trNotificationPreference`. Bila VAPID belum diset, kembalikan `{ terkirim: 0 }` seperti sekarang.
- [ ] **Step 4:** `npx vitest run tests/push.test.ts` → PASS.
- [ ] **Step 5:** `npm test`, `npm run typecheck`, `npm run lint` bersih. (`tests/jobs-idempoten.test.ts` masih lulus karena memakai tiruan `@/lib/push`.)
- [ ] **Step 6: Commit** `feat(push): pengiriman terbagi per kelompok lewat binding Worker`

### Task 2: Rute `/api/push/lot`

**Files:**
- Create: `src/app/api/push/lot/route.ts`, `tests/push-lot-route.test.ts`

**Interfaces — Consumes:** `kirimLot`, `PesanPush`, `HasilLot` (Task 1), `cocokSecret` dari `@/lib/cron-auth`. **Produces:** `POST /api/push/lot` dengan body `{ daftar: PesanPush[] }` (1-10 entri) dan respons `HasilLot`.

- [ ] **Step 1: Tes gagal.** Mock `@/lib/push` (`kirimLot: vi.fn(async () => ({ terkirim: 2, mati: ["https://x/mati"] }))`), `process.env.CRON_SECRET = "rahasia"`. Kasus: tanpa header → 401 dan `kirimLot` tidak dipanggil; `Bearer salah` → 401; body bukan JSON → 400; `daftar` kosong → 400; 11 entri → 400; endpoint bukan URL → 400; 10 entri valid → 200 dan JSON `{ terkirim: 2, mati: ["https://x/mati"] }` dengan `kirimLot` dipanggil sekali berisi 10 entri; `CRON_SECRET` tidak diset → 401.
- [ ] **Step 2:** `npx vitest run tests/push-lot-route.test.ts` → FAIL.
- [ ] **Step 3: Implementasi** `POST` dengan skema Zod (`endpoint: z.url()`, `p256dh`, `auth`: string tak kosong ≤ 255, `isi`: `title` ≤ 200, `body` ≤ 1000, `url` opsional ≤ 500), `export const dynamic = "force-dynamic"`.
- [ ] **Step 4:** tes PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(push): rute lot untuk pengiriman terbagi`

### Task 3: Cron mengumpulkan pesan dan dibatasi per putaran

**Files:**
- Modify: `src/lib/jobs.ts`, `tests/jobs-idempoten.test.ts`
- Create: `tests/jobs-batas.test.ts`

**Interfaces — Consumes:** `kirimKePenghuniBanyak(pesan: { id_penghuni: string; isi: IsiNotifikasi }[]): Promise<{ terkirim: number }>` (Task 1). **Produces:** `jalankanPengingatJatuhTempo` dan `sinkronStatusPengaduan` mempertahankan bentuk hasil sekarang (`tagihan_diperiksa`, `notifikasi_terkirim`; `diperiksa`, `pertama_kali_dicatat`, `notifikasi_terkirim`). Konstanta `MAKS_PER_PUTARAN = 10` (tidak diekspor).

- [ ] **Step 1: Perbarui `tests/jobs-idempoten.test.ts`** agar tiruan menjadi `vi.mock("@/lib/push", () => ({ kirimKePenghuniBanyak: kirim }))` dengan `kirim = vi.fn(async (pesan: unknown[]) => ({ terkirim: pesan.length }))`. Pernyataan "dipanggil tepat 1 kali" diganti dengan total pesan yang diterima semua pemanggilan (`kirim.mock.calls.flatMap(([p]) => p).length`) sama dengan 1, dan "tidak dipanggil" diganti dengan total pesan 0.
- [ ] **Step 2: Tes baru `tests/jobs-batas.test.ts`** (pola sama: `buatDbUji`, waktu palsu, tiruan push). Kasus:
  - 12 penghuni dengan sewa lunas berakhir H-3: putaran 1 → total pesan 10 dalam **satu** pemanggilan `kirim`; putaran 2 → 2 pesan; putaran 3 → 0. Tidak ada `id_penghuni` yang muncul dua kali di seluruh putaran.
  - `sinkronStatusPengaduan`: 12 pengaduan yang statusnya berubah dari `Menunggu` ke `Diproses` (baris `trComplainSync` sudah ada dengan `last_status = "Menunggu"`): putaran 1 → 10 pesan dalam satu pemanggilan, putaran 2 → 2 pesan; isi pesan memuat `url` `/pengaduan/<id>` dan `title` `Pengaduan Diproses`.
  - Pengaduan yang baru pertama kali dicatat tidak mengirim pesan.
- [ ] **Step 3:** `npx vitest run tests/jobs-idempoten.test.ts tests/jobs-batas.test.ts` → FAIL.
- [ ] **Step 4: Implementasi di `src/lib/jobs.ts`.** Ganti impor ke `kirimKePenghuniBanyak`. `jalankanPengingatJatuhTempo`: kumpulkan `pesan` alih-alih memanggil kirim di loop; hitung jumlah pengingat yang berhasil dicatat pada tabel penjaga (sewa dan cicilan berbagi satu penghitung) dan hentikan kedua loop saat mencapai `MAKS_PER_PUTARAN`, sebelum menyisipkan penjaga berikutnya; setelah loop, `await kirimKePenghuniBanyak(pesan)` bila tidak kosong. `sinkronStatusPengaduan`: proses `berubah.slice(0, MAKS_PER_PUTARAN)`; bangun daftar pesan dulu, `await kirimKePenghuniBanyak(pesan)`, baru lakukan `upsert` `trComplainSync` untuk tiap baris (urutan "kirim lalu catat" dipertahankan).
- [ ] **Step 5:** tes PASS; `npm test` seluruhnya.
- [ ] **Step 6: Commit** `feat(cron): kumpulkan pesan push dan batasi 10 per putaran`

### Task 4: Pendaftaran perangkat tidak melepas tautan penghuni

**Files:**
- Modify: `src/app/api/push/subscribe/route.ts`
- Create: `tests/push-subscribe.test.ts`

- [ ] **Step 1: Tes gagal.** Mock `@/db` dengan `buatDbUji()` dan `@/lib/tenant` (`getPenghuniAktif` = `vi.fn()`); siapkan dua penghuni di `occupancy_history`. Body sah: `{ endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" } }`. Kasus:
  - sesi penghuni A → baris tersimpan dengan `id_penghuni = "A"`, status 201.
  - pendaftaran ulang endpoint yang sama **tanpa sesi** (`getPenghuniAktif` mengembalikan `null`) → `id_penghuni` tetap `"A"`.
  - pendaftaran ulang dengan sesi penghuni B → `id_penghuni` menjadi `"B"` dan `deleted_at` dikosongkan.
  - endpoint baru tanpa sesi → baris dibuat dengan `id_penghuni` NULL.
  - body tidak valid → 400.
- [ ] **Step 2:** `npx vitest run tests/push-subscribe.test.ts` → FAIL pada kasus tanpa sesi.
- [ ] **Step 3: Implementasi:** pada `onConflictDoUpdate.set`, `id_penghuni` bernilai `idPenghuni` bila ada, selain itu `sql\`${trPushSubscription.id_penghuni}\``(nilai lama).
- [ ] **Step 4:** tes PASS; `npm test`.
- [ ] **Step 5: Commit** `fix(push): pendaftaran tamu tidak melepas tautan perangkat`

### Task 5: Logika layar gerbang dan pendaftaran di klien

**Files:**
- Create: `src/lib/gerbang-push.ts`, `src/lib/push-klien.ts`, `tests/gerbang-push.test.ts`
- Modify: `src/components/notification-opt-in.tsx`

**Interfaces — Produces:**
```ts
// gerbang-push.ts (murni, tanpa API peramban)
export type KeadaanPerangkat = {
  didukung: boolean;            // Notification, serviceWorker, dan PushManager ada
  izin: "default" | "granted" | "denied";
  ios: boolean;
  mandiri: boolean;             // dibuka dari ikon Layar Utama
  adaLangganan: boolean;
};
export type Layar = "lolos" | "daftar_ulang" | "pasang_layar_utama" | "aktifkan" | "ditolak" | "tidak_didukung";
export function tentukanLayar(k: KeadaanPerangkat): Layar;
export const TEKS_GERBANG: { ios: string; android: string; ditolak: string; tidakDidukung: string; tombol: string; aktif: string };
// push-klien.ts (peramban)
export function urlBase64ToUint8Array(base64: string): Uint8Array;
export function bacaKeadaanPerangkat(): Promise<KeadaanPerangkat>;     // memakai navigator/Notification/matchMedia
export function daftarkanPerangkat(): Promise<"granted" | "denied" | "default" | "gagal">; // izin → serviceWorker.ready → subscribe → POST /api/push/subscribe
```

Aturan `tentukanLayar`, dievaluasi berurutan: `ios && !mandiri` → `pasang_layar_utama`; `!didukung` → `tidak_didukung`; `izin === "denied"` → `ditolak`; `izin === "granted" && adaLangganan` → `lolos`; `izin === "granted" && !adaLangganan` → `daftar_ulang`; selain itu → `aktifkan`.

- [ ] **Step 1: Tes gagal** di `tests/gerbang-push.test.ts`, satu `it` per baris aturan di atas ditambah: Android Chrome belum diizinkan → `aktifkan`; iPhone mandiri belum diizinkan → `aktifkan`; iPhone mandiri izin granted tanpa langganan → `daftar_ulang`; iPhone di Safari walau izin granted → `pasang_layar_utama`; `TEKS_GERBANG.ios === "Untuk perangkat iOS, tambahkan Teman Rara ke Layar Utama/Home Screen"` dan tiga teks lain sama persis dengan Global Constraints; `urlBase64ToUint8Array("AQID")` menghasilkan `[1, 2, 3]` dan menangani karakter `-` dan `_` (`"-_8"` → `[251, 255]`).
- [ ] **Step 2:** `npx vitest run tests/gerbang-push.test.ts` → FAIL.
- [ ] **Step 3: Implementasi** `gerbang-push.ts` dan `push-klien.ts`. `bacaKeadaanPerangkat`: `ios` dari `navigator.userAgent` (`iPhone|iPad|iPod`) atau `navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1`; `mandiri` dari `(navigator as { standalone?: boolean }).standalone === true` atau `matchMedia("(display-mode: standalone)").matches`; `adaLangganan` dari `(await (await navigator.serviceWorker.ready).pushManager.getSubscription()) !== null` hanya bila `didukung`. `daftarkanPerangkat` memanggil `Notification.requestPermission()` sebagai `await` **pertama** di fungsi (harus tetap dalam handler ketukan, syarat iOS), lalu berlangganan dengan `NEXT_PUBLIC_VAPID_PUBLIC_KEY` dan `POST /api/push/subscribe` dengan `sub.toJSON()`; galat apa pun → `"gagal"`.
- [ ] **Step 4:** ubah `notification-opt-in.tsx` agar tombol "Aktifkan" memakai `daftarkanPerangkat()` dan salinan `urlBase64ToUint8Array` lokal dihapus; perilaku kartu (muncul hanya saat izin `default` atau `denied`) tidak berubah.
- [ ] **Step 5:** tes PASS; `npm test`, `npm run typecheck`, `npm run lint`.
- [ ] **Step 6: Commit** `feat(push): logika layar gerbang dan pendaftaran perangkat di klien`

### Task 6: Gerbang di halaman penghuni

**Files:**
- Create: `src/components/gerbang-push.tsx`, `src/components/pembungkus-gerbang.tsx`, `src/app/kamar/layout.tsx`, `src/app/pengaduan/layout.tsx`, `src/app/profil/layout.tsx`, `src/app/pengajuan/layout.tsx`, `tests/pembungkus-gerbang.test.ts`

**Interfaces — Consumes:** `tentukanLayar`, `bacaKeadaanPerangkat`, `daftarkanPerangkat`, `TEKS_GERBANG` (Task 5); `getSesiPenghuni` dari `@/lib/tenant`. **Produces:** `<PembungkusGerbang>{children}</PembungkusGerbang>` (async server component) dan `<GerbangPush aktif={boolean}>{children}</GerbangPush>` (klien).

- [ ] **Step 1: Tes gagal** di `tests/pembungkus-gerbang.test.ts` untuk fungsi murni `gerbangDiperlukan(flag: string | undefined, statusSesi: string): boolean` yang diekspor dari `src/components/pembungkus-gerbang.tsx`: `("1", "aktif")` → true; `(undefined, "aktif")` → false; `("0", "aktif")` → false; `("1", "tamu")` → false; `("1", "belum_klaim")` → false; `("1", "berakhir")` → false (gunakan nilai status yang benar-benar dikembalikan `getSesiPenghuni`; baca `src/lib/tenant.ts` untuk daftarnya).
- [ ] **Step 2:** `npx vitest run tests/pembungkus-gerbang.test.ts` → FAIL.
- [ ] **Step 3: Implementasi.** `PembungkusGerbang`: `const sesi = await getSesiPenghuni()`, `aktif = gerbangDiperlukan(process.env.GERBANG_PUSH, sesi.status)`, render `<GerbangPush aktif={aktif}>`. Empat berkas `layout.tsx` masing-masing `export default function Layout({ children }) { return <PembungkusGerbang>{children}</PembungkusGerbang>; }`. `GerbangPush` (klien): bila `!aktif` render `children` apa adanya. Bila aktif: render `children` selalu (tanpa kedipan bagi yang lolos) dan setelah mount panggil `bacaKeadaanPerangkat()` + `tentukanLayar()`. `lolos` → tidak ada overlay. `daftar_ulang` → panggil `daftarkanPerangkat()` diam-diam tanpa overlay. Layar lain → overlay penuh (`fixed inset-0 z-[60]`, latar `bg-surface`, tidak ada tombol tutup) dan pembungkus `children` diberi `inert` serta `aria-hidden`. Isi overlay: `pasang_layar_utama` menampilkan `TEKS_GERBANG.ios`; `aktifkan` menampilkan tombol `TEKS_GERBANG.tombol` (hasil `daftarkanPerangkat()` `"granted"` → muat ulang keadaan; `"denied"` → layar `ditolak`; `"gagal"` → pesan galat singkat di atas tombol) dan, bila bukan iOS, kalimat `TEKS_GERBANG.android`; `ditolak` → `TEKS_GERBANG.ditolak`; `tidak_didukung` → `TEKS_GERBANG.tidakDidukung`. Pakai kelas gaya yang sudah ada (`t-h2`, `t-body-sm`, tombol seperti `FlowButton`/`bg-action`, target sentuh `min-h-12`).
- [ ] **Step 4:** tes PASS; `npm test`, `npm run typecheck`, `npm run lint`.
- [ ] **Step 5: Verifikasi lokal** (bukan produksi, dan **jangan mengubah** `.env.uji.local` maupun `local.db`): buat salinan `local.db` di folder scratchpad, jalankan migrasi 013 pada salinan itu (`DATABASE_URL=file:<salinan> node scripts/migrasi.mjs db/migrations/013_masukan_anonim.sql`), lalu pakai peluncur sementara di scratchpad yang mengatur `process.env.DATABASE_URL` ke salinan dan `process.env.GERBANG_PUSH = "1"`, memanggil `process.loadEnvFile(".env.uji.local")` (tidak menimpa variabel yang sudah ada), lalu memulai `next dev -p 3100` lewat `pathToFileURL`. Daftarkan peluncur di `.claude/launch.json` sementara dan kembalikan file itu persis seperti semula setelahnya. Di peramban panel: hapus service worker dan cache (`navigator.serviceWorker.getRegistrations()` lalu `unregister`, `caches.delete`) karena CSS dev bisa tertahan. Periksa `/kamar` menampilkan overlay saat izin `default`, `/` (Beranda) tidak digerbang, dan tanpa `GERBANG_PUSH` (mulai ulang tanpa variabel itu) `/kamar` tampil normal. Hentikan server dan hapus salinan database setelahnya. Bila server uji tidak bisa dijalankan, laporkan "tidak terverifikasi di peramban" apa adanya.
- [ ] **Step 6: Commit** `feat(push): gerbang izin notifikasi di halaman penghuni (saklar GERBANG_PUSH)`

### Task 7: Kartu status di Profil, hapus toggle

**Files:**
- Modify: `src/components/pengaturan-notifikasi.tsx`, `src/app/profil/page.tsx`, `src/app/profil/actions.ts`

**Interfaces — Consumes:** `tentukanLayar`, `bacaKeadaanPerangkat`, `TEKS_GERBANG` (Task 5). **Produces:** `<PengaturanNotifikasi />` tanpa props.

- [ ] **Step 1:** `PengaturanNotifikasi` menjadi komponen klien tanpa saklar: saat mount hitung `tentukanLayar(await bacaKeadaanPerangkat())`. `lolos` atau `daftar_ulang` → teks `TEKS_GERBANG.aktif` dengan ikon centang; `pasang_layar_utama`, `ditolak`, `tidak_didukung` → teks penjelasan yang sama dengan gerbang; `aktifkan` → teks `Notifikasi belum aktif di perangkat ini` dengan tombol `TEKS_GERBANG.tombol` (memakai `daftarkanPerangkat()`). Di bawahnya selalu: `Pengumuman, status pengaduan, dan pengingat tagihan dikirim ke perangkat yang sudah memberi izin.` Tidak ada `<input type="checkbox">`.
- [ ] **Step 2:** di `src/app/profil/page.tsx` hapus impor `trNotificationPreference`, `eq`, kueri preferensi (sisakan `currentUser()` bersyarat), dan prop `awal`; render `<PengaturanNotifikasi />`. Di `src/app/profil/actions.ts` hapus `simpanPreferensi`, `JENIS`, `preferensiSchema`, dan impor yang menjadi tidak terpakai.
- [ ] **Step 3:** `grep` memastikan tidak ada lagi referensi `simpanPreferensi` atau `push_enabled` di `src/` dan `tests/` (kecuali `src/db/schema.ts` dan `tests/` yang sengaja menyisipkan baris preferensi pada Task 1).
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npm run lint` bersih.
- [ ] **Step 5: Verifikasi lokal** dengan cara yang sama seperti Task 6 Step 5: `/profil` menampilkan kartu status, tanpa saklar, di desktop dan lebar HP; kolom kanan tetap sejajar (tombol Keluar di bawah kartu Keamanan Akun).
- [ ] **Step 6: Commit** `feat(push): kartu status notifikasi tanpa saklar`

### Task 8: Dokumentasi dan verifikasi akhir

**Files:**
- Modify: `README.md`

- [ ] **Step 1:** di bagian variabel lingkungan `README.md` catat `GERBANG_PUSH` (nilai `1` menghidupkan gerbang; dipasang lewat dashboard Cloudflare, tidak lewat GitHub) dan `PUSH_PER_LOT` (opsional, 1-10, bawaan 3), tanpa nilai rahasia.
- [ ] **Step 2: Verifikasi akhir** pada pohon bersih: `npm test`, `npm run typecheck`, `npm run lint`; simulasi CI pada klon bersih (`git clone` ke folder sementara, `npm ci`, ketiga perintah itu) dengan Node 24.
- [ ] **Step 3: Daftar uji manual setelah deploy** ditambahkan ke akhir dokumen rencana ini (bukan dikerjakan agen): (a) deploy dengan `GERBANG_PUSH` tidak diset; (b) buat pengaduan dengan akun sendiri, tanggapi dari Ops, notifikasi masuk ke perangkat akun itu; (c) coba di iPhone (Layar Utama) dan HP Android (Chrome); (d) pasang `GERBANG_PUSH=1` di dashboard Cloudflare; (e) pantau "Errors by outcome" untuk `exceededCpu` pada pengumuman pertama dan turunkan `PUSH_PER_LOT` bila ada.
- [ ] **Step 4: Commit** `docs: variabel GERBANG_PUSH dan PUSH_PER_LOT`

---

## Daftar uji manual setelah deploy (dijalankan pengguna, bukan agen)

1. Deploy dengan `GERBANG_PUSH` **tidak** diset. Pastikan Kamar, Pengaduan, Profil, dan Pengajuan tampil normal untuk akun penghuni.
2. Dengan akun sendiri di iPhone (ditambahkan ke Layar Utama) dan HP Android (Chrome): buka kartu "Aktifkan pemberitahuan" di Beranda, izinkan, lalu cek kartu status di Profil berbunyi "Notifikasi aktif di perangkat ini".
3. Buat pengaduan dengan akun itu, tanggapi dari Ops. Notifikasi hanya masuk ke perangkat akun itu.
4. Pasang `GERBANG_PUSH=1` di dashboard Cloudflare. Dengan perangkat yang belum mengizinkan: layar "Aktifkan notifikasi untuk melanjutkan" tampil, tombol meminta izin, dan setelah diizinkan halaman terbuka. Di iPhone yang dibuka dari Safari: teks Layar Utama tampil.
5. Pasang pengumuman dari Ops. Pantau dashboard **Workers & Pages → teman-rara → Metrics → Errors by outcome** untuk `exceededCpu`; bila ada, turunkan `PUSH_PER_LOT` lewat dashboard.
6. Jalan mundur: hapus atau ubah `GERBANG_PUSH` di dashboard Cloudflare; efeknya langsung.
