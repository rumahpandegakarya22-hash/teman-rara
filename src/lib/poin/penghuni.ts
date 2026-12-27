import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { appConfig, pelanggaranPeraturan as p, sanksiPenghuni as s } from "@/db/schema";
import { catatanDihitung, eskalasiUntuk, poinAktif, type Catatan } from "./hitung";

export type StatusCatatan = "bisa_banding" | "diproses" | "berlaku" | "banding_diterima" | "dibatalkan";
export type CatatanPenghuni = {
  id: number;
  tanggal: string;
  kode: string;
  nama: string;
  poin: number;
  deskripsi: string;
  adaBukti: boolean;
  status: StatusCatatan;
  batasBanding: string | null;
};
export type SanksiPenghuni = { id: number; nama: string; denda: number; jatuhTempo: string | null; status: string };
export type PoinPenghuni = {
  total: number;
  hangusBerikut: string | null;
  catatan: CatatanPenghuni[];
  sanksi: SanksiPenghuni[];
};

const format = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");

export const waktuWIB = (sekarang: Date = new Date()) => format(sekarang.getTime() + 7 * 3_600_000);

// String WIB dibaca seolah UTC supaya hasilnya tidak bergantung zona waktu server.
export const tambahJam = (waktu: string, jam: number) =>
  format(Date.parse(`${waktu.replace(" ", "T")}:00Z`) + jam * 3_600_000);

export async function bacaParameter() {
  const baris = await db
    .select({ key: appConfig.key, value: appConfig.value })
    .from(appConfig)
    .where(inArray(appConfig.key, ["poin_berlaku_sejak", "poin_jam_keberatan"]));
  const nilai = new Map(baris.map((b) => [b.key, b.value.trim()]));
  const jam = nilai.get("poin_jam_keberatan");
  return {
    berlakuSejak: nilai.get("poin_berlaku_sejak") ?? "",
    jamKeberatan: jam && Number.isFinite(Number(jam)) ? Number(jam) : 48,
  };
}

/** Aturan tampil tanpa penyaring penghuni (dipakai job push). */
export const tampilSemua = (berlakuSejak: string) =>
  and(
    isNotNull(p.status),
    ne(p.diberitahu_pada, ""), // NULL ikut tersaring
    gte(p.tanggal, berlakuSejak),
  );

/** Satu-satunya aturan "catatan tampil bagi penghuni". */
export const tampil = (idPenghuni: string, berlakuSejak: string) =>
  and(eq(p.id_penghuni, idPenghuni), tampilSemua(berlakuSejak));

export async function getPoinPenghuni(
  idPenghuni: string,
  sekarang: Date = new Date(),
  denganSanksi = true,
): Promise<PoinPenghuni | null> {
  const { berlakuSejak, jamKeberatan } = await bacaParameter();
  if (!berlakuSejak) return null;
  const kini = waktuWIB(sekarang);
  const hariIni = kini.slice(0, 10);

  const baris = await db
    .select({
      id: p.id,
      tanggal: p.tanggal,
      kode: p.kode,
      nama: p.jenis,
      deskripsi: p.deskripsi,
      bukti: p.bukti_url,
      status: p.status,
      voidPada: p.void_pada,
      diberitahuPada: p.diberitahu_pada,
      keberatanPada: p.keberatan_pada,
      poin: p.poin,
      poinEskalasi: p.poin_eskalasi,
      jendelaEskalasiHari: p.jendela_eskalasi_hari,
      masaHangusHari: p.masa_hangus_hari,
      hariBersih: p.hari_bersih,
      poinTurun: p.poin_turun,
    })
    .from(p)
    .where(tampil(idPenghuni, berlakuSejak))
    .orderBy(desc(p.tanggal), desc(p.id));

  const daftar = baris.map((b) => {
    const batas = tambahJam(b.diberitahuPada!, jamKeberatan);
    const status: StatusCatatan = b.voidPada
      ? "dibatalkan"
      : b.status === "dibatalkan"
        ? "banding_diterima"
        : b.status === "berlaku"
          ? "berlaku"
          : b.keberatanPada
            ? "diproses"
            : kini >= batas
              ? "berlaku"
              : "bisa_banding";
    const hitung: Catatan = {
      id: b.id,
      tanggal: b.tanggal,
      kode: b.kode ?? "",
      poin: b.poin ?? 0,
      poinEskalasi: b.poinEskalasi ?? 0,
      jendelaEskalasiHari: b.jendelaEskalasiHari ?? 0,
      masaHangusHari: b.masaHangusHari ?? 0,
      hariBersih: b.hariBersih ?? 0,
      poinTurun: b.poinTurun ?? 0,
      status: status === "berlaku" ? "berlaku" : "dicatat",
      void: !!b.voidPada,
    };
    return { b, status, batas, hitung };
  });

  const semua = daftar.map((d) => d.hitung);
  const dihitung = catatanDihitung(semua, hariIni, berlakuSejak);
  const { total, rincian } = poinAktif(semua, hariIni, berlakuSejak);

  const idBerlaku = baris.filter((b) => !b.voidPada).map((b) => b.id);
  const sanksi = !denganSanksi || idBerlaku.length === 0 ? [] : await db
    .select({ id: s.id, nama: s.nama, denda: s.denda, jatuhTempo: s.jatuh_tempo, status: s.status })
    .from(s)
    .where(
      and(
        eq(s.id_penghuni, idPenghuni),
        // Void di Ops membiarkan sanksi 'selesai' tetapi mengabaikannya.
        inArray(s.pelanggaran_id, idBerlaku),
        ne(s.status, "dibatalkan"), // sanksi yang diabaikan owner: tidak pernah sampai ke penghuni
      ),
    )
    .orderBy(desc(s.id));

  return {
    total,
    hangusBerikut: rincian.map((r) => r.hangusPada).sort()[0] ?? null,
    catatan: daftar.map(({ b, status, batas, hitung }) => ({
      id: b.id,
      tanggal: b.tanggal,
      kode: hitung.kode,
      nama: b.nama,
      poin: hitung.poin + (dihitung.includes(hitung) ? eskalasiUntuk(dihitung, hitung) : 0),
      deskripsi: b.deskripsi,
      adaBukti: !!b.bukti,
      status,
      batasBanding: status === "bisa_banding" ? batas : null,
    })),
    sanksi,
  };
}

export async function ringkasPoin(idPenghuni: string): Promise<{ total: number } | null> {
  try {
    // Halaman Kamar hanya menampilkan total, jadi sanksi tidak dikueri.
    const poin = await getPoinPenghuni(idPenghuni, new Date(), false);
    return poin && { total: poin.total };
  } catch (e) {
    console.error("[poin] gagal memuat ringkasan:", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function getBuktiUrl(idPenghuni: string, id: number): Promise<string | null> {
  const { berlakuSejak } = await bacaParameter();
  if (!berlakuSejak) return null;
  const [baris] = await db
    .select({ bukti: p.bukti_url })
    .from(p)
    .where(and(eq(p.id, id), tampil(idPenghuni, berlakuSejak)));
  return baris?.bukti || null;
}
