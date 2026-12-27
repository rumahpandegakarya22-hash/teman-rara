import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buatDbUji } from "./helpers/db-uji";
import { appConfig, occupancyHistory, pelanggaranPeraturan, sanksiPenghuni } from "@/db/schema";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  return { db: uji.db };
});

// Impor dinamis: `uji` harus sudah ada saat factory vi.mock berjalan.
const { bacaParameter, getBuktiUrl, getPoinPenghuni, ringkasPoin, tambahJam, waktuWIB } = await import("@/lib/poin/penghuni");

const KINI = new Date("2027-01-10T03:00:00Z"); // 2027-01-10 10:00 WIB
const SAYA = "P-1";

async function atur(key: string, value: string) {
  await uji.db.insert(appConfig).values({ key, value }).onConflictDoUpdate({ target: appConfig.key, set: { value } });
}

async function catat(isi: Partial<typeof pelanggaranPeraturan.$inferInsert> = {}) {
  const [baris] = await uji.db
    .insert(pelanggaranPeraturan)
    .values({
      id_penghuni: SAYA,
      tanggal: "2027-01-05",
      jenis: "Jam malam",
      deskripsi: "Pulang lewat jam",
      kode: "R1",
      poin: 1,
      poin_eskalasi: 1,
      jendela_eskalasi_hari: 7,
      masa_hangus_hari: 90,
      hari_bersih: 30,
      poin_turun: 1,
      status: "berlaku",
      diberitahu_pada: "2027-01-05 09:00",
      ...isi,
    })
    .returning({ id: pelanggaranPeraturan.id });
  return baris.id;
}

const baca = async () => (await getPoinPenghuni(SAYA, KINI))!;

beforeAll(async () => {
  await uji.db
    .insert(occupancyHistory)
    .values([SAYA, "P-2"].map((id) => ({ id_penghuni: id, nama: id, no_kamar: id, tanggal_mulai: "2026-01-01" })));
});

beforeEach(async () => {
  await uji.db.delete(sanksiPenghuni);
  await uji.db.delete(pelanggaranPeraturan);
  await atur("poin_berlaku_sejak", "2027-01-01");
  await atur("poin_jam_keberatan", "48");
});

describe("waktu", () => {
  it("WIB dan geser jam", () => {
    expect(waktuWIB(KINI)).toBe("2027-01-10 10:00");
    expect(waktuWIB(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01 00:00");
    expect(tambahJam("2027-01-31 23:30", 1)).toBe("2027-02-01 00:30");
    expect(tambahJam("2027-01-10 10:00", -48)).toBe("2027-01-08 10:00");
  });
});

describe("bacaParameter", () => {
  it("jam keberatan bawaan 48", async () => {
    await uji.db.delete(appConfig).where(eq(appConfig.key, "poin_jam_keberatan"));
    expect(await bacaParameter()).toEqual({ berlakuSejak: "2027-01-01", jamKeberatan: 48 });
    await atur("poin_jam_keberatan", "");
    expect((await bacaParameter()).jamKeberatan).toBe(48);
    await atur("poin_jam_keberatan", "24");
    expect((await bacaParameter()).jamKeberatan).toBe(24);
  });
});

describe("getPoinPenghuni", () => {
  it("belum diberlakukan", async () => {
    await catat();
    await atur("poin_berlaku_sejak", "");
    expect(await getPoinPenghuni(SAYA, KINI)).toBeNull();
  });

  it("hanya yang tampil", async () => {
    await catat({ id_penghuni: "P-2" });
    await catat({ diberitahu_pada: null });
    await catat({ diberitahu_pada: "" });
    await catat({ status: null });
    await catat({ tanggal: "2026-12-31" });
    const h = await baca();
    expect(h).toEqual({ total: 0, hangusBerikut: null, catatan: [], sanksi: [] });
  });

  it("status efektif: masih bisa banding", async () => {
    await catat({ status: "dicatat", diberitahu_pada: "2027-01-09 10:01" });
    const h = await baca();
    expect(h.total).toBe(0);
    expect(h.catatan[0]).toMatchObject({ status: "bisa_banding", batasBanding: "2027-01-11 10:01" });
  });

  it("status efektif: lewat batas menjadi berlaku", async () => {
    await catat({ status: "dicatat", diberitahu_pada: "2027-01-08 10:00", poin: 3 });
    const h = await baca();
    expect(h.total).toBe(3);
    expect(h.catatan[0]).toMatchObject({ status: "berlaku", batasBanding: null, poin: 3 });
  });

  it("status efektif: banding diproses dan banding diterima", async () => {
    await catat({ status: "dicatat", keberatan_pada: "2027-01-06 09:00", diberitahu_pada: "2027-01-05 09:00" });
    await catat({ status: "dibatalkan", keberatan_pada: "2027-01-06 09:00", tanggal: "2027-01-04" });
    const h = await baca();
    expect(h.total).toBe(0);
    expect(h.catatan.map((c) => c.status)).toEqual(["diproses", "banding_diterima"]);
    expect(h.catatan.map((c) => c.batasBanding)).toEqual([null, null]);
  });

  it("void", async () => {
    await catat({ void_pada: "2027-01-06 09:00" });
    const h = await baca();
    expect(h.total).toBe(0);
    expect(h.catatan[0]).toMatchObject({ status: "dibatalkan", batasBanding: null });
  });

  it("eskalasi, urutan terbaru dulu, dan hangus terdekat", async () => {
    await catat({ tanggal: "2027-01-03" });
    await catat({ tanggal: "2027-01-06" });
    const h = await baca();
    expect(h.total).toBe(3);
    expect(h.catatan.map((c) => [c.tanggal, c.poin])).toEqual([
      ["2027-01-06", 2],
      ["2027-01-03", 1],
    ]);
    expect(h.hangusBerikut).toBe("2027-04-04");
  });

  it("sanksi hanya milik catatan yang tampil", async () => {
    const tampil = await catat();
    const tersembunyi = await catat({ diberitahu_pada: null });
    const lain = await catat({ id_penghuni: "P-2" });
    const dasar = { id_penghuni: SAYA, jenis: "satuan" as const, denda: 50000, jatuh_tempo: "2027-01-20" };
    await uji.db.insert(sanksiPenghuni).values([
      { ...dasar, pelanggaran_id: tampil, nama: "Denda A" },
      { ...dasar, pelanggaran_id: tersembunyi, nama: "Denda B" },
      { ...dasar, id_penghuni: "P-2", pelanggaran_id: lain, nama: "Denda C" },
    ]);
    const h = await baca();
    expect(h.sanksi).toEqual([
      { id: expect.any(Number), nama: "Denda A", denda: 50000, jatuhTempo: "2027-01-20", status: "belum_dilaksanakan" },
    ]);
  });

  it("sanksi dibatalkan tidak pernah sampai ke penghuni", async () => {
    const id = await catat();
    await uji.db.insert(sanksiPenghuni).values({
      id_penghuni: SAYA,
      pelanggaran_id: id,
      jenis: "satuan",
      nama: "Denda diabaikan",
      denda: 50000,
      status: "dibatalkan",
    });
    expect((await baca()).sanksi).toEqual([]);
  });

  it("sanksi catatan void tidak dikirim, termasuk yang sudah selesai", async () => {
    const id = await catat({ void_pada: "2027-01-06 09:00" });
    await uji.db.insert(sanksiPenghuni).values({
      id_penghuni: SAYA,
      pelanggaran_id: id,
      jenis: "tangga",
      nama: "Surat teguran",
      status: "selesai",
    });
    expect((await baca()).sanksi).toEqual([]);
  });

  it("tidak bocor", async () => {
    await catat({
      saksi: "RAHASIA-SAKSI",
      dicatat_oleh: "RAHASIA-PENCATAT",
      diputus_oleh: "RAHASIA-PEMUTUS",
      void_alasan: "RAHASIA-VOID",
      void_pada: "2027-01-06 09:00",
      bukti_url: "https://drive.google.com/file/d/RAHASIA-BUKTI/view",
    });
    const h = await baca();
    expect(h.catatan[0].adaBukti).toBe(true);
    expect(JSON.stringify(h)).not.toContain("RAHASIA");
  });
});

describe("getBuktiUrl", () => {
  const url = "https://drive.google.com/file/d/ABC/view";

  it("hanya catatan yang tampil milik sendiri", async () => {
    const tampil = await catat({ bukti_url: url });
    const lain = await catat({ id_penghuni: "P-2", bukti_url: url });
    const belum = await catat({ diberitahu_pada: null, bukti_url: url });
    const lama = await catat({ tanggal: "2026-12-31", bukti_url: url });
    const tanpa = await catat();
    expect(await getBuktiUrl(SAYA, tampil)).toBe(url);
    for (const id of [lain, belum, lama, tanpa, 9999]) expect(await getBuktiUrl(SAYA, id)).toBeNull();
    await atur("poin_berlaku_sejak", "");
    expect(await getBuktiUrl(SAYA, tampil)).toBeNull();
  });
});

describe("ringkasPoin", () => {
  it("total saja", async () => {
    await catat();
    expect(await ringkasPoin(SAYA)).toEqual({ total: expect.any(Number) });
  });

  it("belum diberlakukan", async () => {
    await atur("poin_berlaku_sejak", "");
    expect(await ringkasPoin(SAYA)).toBeNull();
  });

  it("query gagal: null, tidak melempar", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await uji.client.execute("ALTER TABLE pelanggaran_peraturan RENAME TO pelanggaran_hilang");
    try {
      expect(await ringkasPoin(SAYA)).toBeNull();
      expect(log).toHaveBeenCalled();
    } finally {
      await uji.client.execute("ALTER TABLE pelanggaran_hilang RENAME TO pelanggaran_peraturan");
      log.mockRestore();
    }
  });
});
