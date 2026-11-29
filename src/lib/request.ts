import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { feedback, tenantComplain, trComplainPhoto, trMasukanAnonim } from "@/db/schema";
import { anonimSiap, kodeSamaran } from "@/lib/anonim";

export function getDaftarPengaduan(idPenghuni: string, limit = 30) {
  return db
    .select({
      id_complain: tenantComplain.id_complain,
      category: tenantComplain.category,
      kelompok: tenantComplain.kelompok,
      subkategori: tenantComplain.subkategori,
      kategori_lainnya: tenantComplain.kategori_lainnya,
      title: tenantComplain.title,
      status: tenantComplain.status,
      reported_at: tenantComplain.reported_at,
    })
    .from(tenantComplain)
    .where(eq(tenantComplain.id_penghuni, idPenghuni))
    .orderBy(desc(tenantComplain.reported_at))
    .limit(limit);
}

/** Detail pengaduan. Difilter per penghuni supaya id tebakan tidak membocorkan data. */
export async function getPengaduan(idComplain: string, idPenghuni: string) {
  // Foto tidak bergantung pada hasil query utama, jadi diambil bersamaan (satu round trip, bukan dua).
  const fotoQuery = db
    .select({ id: trComplainPhoto.id, file_url: trComplainPhoto.file_url })
    .from(trComplainPhoto)
    .where(eq(trComplainPhoto.id_complain, idComplain));

  const [[row], foto] = await Promise.all([
    db
    .select({
      id_complain: tenantComplain.id_complain,
      category: tenantComplain.category,
      kelompok: tenantComplain.kelompok,
      subkategori: tenantComplain.subkategori,
      kategori_lainnya: tenantComplain.kategori_lainnya,
      title: tenantComplain.title,
      description: tenantComplain.description,
      status: tenantComplain.status,
      reported_at: tenantComplain.reported_at,
      resolved_at: tenantComplain.resolved_at,
      response_note: tenantComplain.response_note,
      responded_at: tenantComplain.responded_at,
    })
    .from(tenantComplain)
    .where(and(eq(tenantComplain.id_complain, idComplain), eq(tenantComplain.id_penghuni, idPenghuni)))
    .limit(1),
    fotoQuery,
  ]);

  if (!row) return null;

  return { ...row, foto };
}

/**
 * Saran & Kritik milik penghuni. Dipisah dari daftar pengaduan karena tidak
 * punya alur status yang bisa dipantau maupun halaman detail — isinya sudah
 * seluruhnya ada di baris ini.
 *
 * `deskripsi` tersimpan sebagai "[tanggal] [jenis] judul — isi" (format yang
 * dipakai bersama Mini Apps Ops). Di-parse balik di sini supaya penghuni
 * melihat teksnya sendiri, bukan penanda internalnya.
 */
export async function getDaftarMasukan(idPenghuni: string, limit = 30) {
  const rows = await db
    .select({
      id: feedback.id_feedback,
      category: feedback.category,
      deskripsi: feedback.deskripsi,
      status: feedback.status,
      reported_at: feedback.reported_at,
    })
    .from(feedback)
    .where(eq(feedback.id_penghuni, idPenghuni))
    .orderBy(desc(feedback.reported_at), desc(feedback.id_feedback))
    .limit(limit);

  return rows.map((r) => {
    const cocok = String(r.deskripsi ?? "").match(/^\[(\d{4}-\d{2}-\d{2})\] \[([^\]]+)\] ([\s\S]*)$/);
    return {
      id: r.id,
      category: r.category,
      jenis: cocok?.[2] ?? "Masukan",
      isi: cocok?.[3] ?? String(r.deskripsi ?? ""),
      status: r.status,
      tanggal: r.reported_at ?? cocok?.[1] ?? null,
    };
  });
}

/**
 * Masukan anonim milik penghuni. Tabelnya tanpa id penghuni, jadi kepemilikan
 * hanya bisa dicek dengan menghitung ulang kode tiap baris.
 */
export async function getMasukanAnonim(idPenghuni: string) {
  if (!anonimSiap()) return [];

  // ponytail: memindai seluruh tabel, cukup sampai beberapa ribu baris; lewat itu batasi per periode.
  const rows = await db
    .select({
      id: trMasukanAnonim.id,
      kode_samaran: trMasukanAnonim.kode_samaran,
      jenis: trMasukanAnonim.jenis,
      category: trMasukanAnonim.category,
      kelompok: trMasukanAnonim.kelompok,
      subkategori: trMasukanAnonim.subkategori,
      kategori_lainnya: trMasukanAnonim.kategori_lainnya,
      judul: trMasukanAnonim.judul,
      isi: trMasukanAnonim.isi,
      periode: trMasukanAnonim.periode,
      status: trMasukanAnonim.status,
      response_note: trMasukanAnonim.response_note,
      responded_at: trMasukanAnonim.responded_at,
    })
    .from(trMasukanAnonim)
    .orderBy(desc(trMasukanAnonim.periode));

  const kode = await Promise.all(rows.map((r) => kodeSamaran(idPenghuni, r.id)));
  return rows.flatMap(({ kode_samaran, ...r }, i) => (kode_samaran === kode[i] ? [r] : []));
}
