import "server-only";
import { driveSiap, getAccessToken, withRetry } from "./google";
import { ambilR2, jenisDariId, r2Siap, simpanR2 } from "./r2";

export const TIPE_DIIZINKAN = ["image/jpeg", "image/png", "application/pdf"] as const;
export const UKURAN_MAKS = 2 * 1024 * 1024; // 2 MB

export type HasilValidasi = { ok: true } | { ok: false; pesan: string };

// Tanda tangan byte awal tiap tipe. `file.type` dikirim klien dan bisa dipalsukan.
const MAGIC: Record<(typeof TIPE_DIIZINKAN)[number], number[]> = {
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "application/pdf": [0x25, 0x50, 0x44, 0x46],
};

/** Validasi server-side: ukuran, tipe, dan isi berkas harus cocok. */
export async function validasiBerkas(file: File): Promise<HasilValidasi> {
  if (file.size === 0) return { ok: false, pesan: "Berkas kosong." };
  if (file.size > UKURAN_MAKS) {
    return { ok: false, pesan: `Ukuran file maksimal ${UKURAN_MAKS / 1024 / 1024} MB.` };
  }
  const tipe = file.type as (typeof TIPE_DIIZINKAN)[number];
  if (!TIPE_DIIZINKAN.includes(tipe)) return { ok: false, pesan: "Format harus JPG, PNG, atau PDF." };

  const awal = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!MAGIC[tipe].every((b, i) => awal[i] === b)) {
    return { ok: false, pesan: "Isi berkas tidak sesuai formatnya. Pilih ulang berkasnya." };
  }
  return { ok: true };
}

// Jenis berkas → folder Drive dan jenis R2 (daftar jenis sama dengan aplikasi operasional).
const TUJUAN = {
  bukti: { folder: process.env.DRIVE_FOLDER_BUKTI_PEMBAYARAN_SEWA, r2: "pembayaran-sewa" },
  aduan: { folder: process.env.DRIVE_FOLDER_PENGADUAN, r2: "pengaduan" },
  penghuni: { folder: process.env.DRIVE_DOKUMEN_PENGHUNI, r2: "penghuni" },
  DP: { folder: process.env.DRIVE_FOLDER_BUKTI_PEMBAYARAN_DP, r2: "pembayaran-dp" },
} as const;

export type JenisBerkas = keyof typeof TUJUAN;

/**
 * Simpan berkas ke R2 (Drive selama env R2 kosong), kembalikan referensi
 * `/api/berkas/<ID>`. Berkas TIDAK publik: penghuni membukanya lewat route
 * terproteksi yang men-stream ulang setelah cek kepemilikan.
 */
export async function simpanGambar(file: File, jenis: JenisBerkas): Promise<string> {
  if (r2Siap()) {
    const id = await simpanR2(TUJUAN[jenis].r2, new Uint8Array(await file.arrayBuffer()), file.type);
    return `/api/berkas/${id}`;
  }
  if (!driveSiap()) throw new Error("Google Drive belum dikonfigurasi (OAuth)");
  const folderId = TUJUAN[jenis].folder;
  if (!folderId) throw new Error(`Folder Drive untuk '${jenis}' belum diset di env`);

  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const nama = `${jenis}-${crypto.randomUUID()}.${ext}`;
  const isi = new Uint8Array(await file.arrayBuffer());

  // Upload multipart/related manual: bagian pertama metadata JSON, bagian kedua
  // byte berkas. Disusun sebagai satu Uint8Array supaya bisa dikirim `fetch`.
  const boundary = `tr${crypto.randomUUID().replace(/-/g, "")}`;
  const enc = new TextEncoder();
  const pembuka = enc.encode(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify({ name: nama, parents: [folderId] })}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${file.type}\r\n\r\n`,
  );
  const penutup = enc.encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(pembuka.length + isi.length + penutup.length);
  body.set(pembuka, 0);
  body.set(isi, pembuka.length);
  body.set(penutup, pembuka.length + isi.length);

  return withRetry(async () => {
    const token = await getAccessToken();
    const res = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );
    if (!res.ok) {
      const teks = await res.text().catch(() => "");
      throw Object.assign(new Error(`Drive upload gagal (${res.status}): ${teks.slice(0, 200)}`), {
        status: res.status,
      });
    }
    const data = (await res.json()) as { id?: string };
    if (!data.id) throw new Error("Drive tidak mengembalikan fileId");
    return `/api/berkas/${data.id}`;
  });
}

/** Ambil isi berkas sebagai buffer + mime: ID `r2_` dari R2, selain itu dari Drive. */
export async function ambilGambar(fileId: string): Promise<{ buffer: Buffer; mime: string }> {
  const jenisR2 = jenisDariId(fileId);
  if (jenisR2) return ambilR2(jenisR2, fileId);

  const id = encodeURIComponent(fileId);
  return withRetry(async () => {
    const token = await getAccessToken();
    const auth = { Authorization: `Bearer ${token}` };

    const [metaRes, mediaRes] = await Promise.all([
      fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=mimeType&supportsAllDrives=true`, {
        headers: auth,
      }),
      fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, {
        headers: auth,
      }),
    ]);
    if (!metaRes.ok) throw Object.assign(new Error(`Drive meta gagal (${metaRes.status})`), { status: metaRes.status });
    if (!mediaRes.ok) throw Object.assign(new Error(`Drive media gagal (${mediaRes.status})`), { status: mediaRes.status });

    const meta = (await metaRes.json()) as { mimeType?: string };
    const buffer = Buffer.from(await mediaRes.arrayBuffer());
    return { buffer, mime: meta.mimeType || "application/octet-stream" };
  });
}
