import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buatDbUji } from "./helpers/db-uji";
import { appConfig, occupancyHistory, pelanggaranPeraturan, trPelanggaranSync } from "@/db/schema";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  return { db: uji.db };
});
type Pesan = { id_penghuni: string; isi: { title: string; body: string; url?: string } };
const kirim = vi.fn(async (pesan: Pesan[]) => ({ terkirim: pesan.length }));
vi.mock("@/lib/push", () => ({ kirimKePenghuniBanyak: kirim }));

const { sinkronPelanggaran } = await import("@/lib/jobs");

const KINI = new Date("2027-01-10T03:00:00Z"); // 2027-01-10 10:00 WIB
const pesanDikirim = () => kirim.mock.calls.flatMap(([pesan]) => pesan);

async function atur(key: string, value: string) {
  await uji.db.insert(appConfig).values({ key, value }).onConflictDoUpdate({ target: appConfig.key, set: { value } });
}

async function catat(isi: Partial<typeof pelanggaranPeraturan.$inferInsert> = {}) {
  const [baris] = await uji.db
    .insert(pelanggaranPeraturan)
    .values({
      id_penghuni: "P-1",
      tanggal: "2027-01-09",
      jenis: "Jam malam",
      deskripsi: "Pulang lewat jam",
      kode: "R1",
      saksi: "RAHASIA-SAKSI",
      dicatat_oleh: "RAHASIA-PENCATAT",
      diputus_oleh: "RAHASIA-PEMUTUS",
      status: "dicatat",
      diberitahu_pada: "2027-01-09 09:00",
      ...isi,
    })
    .returning({ id: pelanggaranPeraturan.id });
  return baris.id;
}

const banding = { keberatan_pada: "2027-01-06 09:00", diberitahu_pada: "2027-01-05 09:00", diputus_pada: "2027-01-09 09:00" };

beforeAll(async () => {
  await uji.db.insert(occupancyHistory).values({ id_penghuni: "P-1", nama: "P-1", no_kamar: "1", tanggal_mulai: "2026-01-01" });
});
afterAll(() => uji.client.close());

beforeEach(async () => {
  kirim.mockClear();
  await uji.db.delete(trPelanggaranSync);
  await uji.db.delete(pelanggaranPeraturan);
  await atur("poin_berlaku_sejak", "2027-01-01");
  await atur("poin_jam_keberatan", "48");
});

describe("sinkronPelanggaran", () => {
  it.each([
    [{}, "Pelanggaran tercatat", "R1 Jam malam. Banding bisa diajukan sampai 11 Januari 2027 09:00 WIB."],
    [{ ...banding, status: "dibatalkan" as const }, "Banding diterima", "R1 Jam malam dibatalkan."],
    [{ ...banding, status: "berlaku" as const }, "Banding ditolak", "R1 Jam malam tetap berlaku."],
  ])("satu pesan per peristiwa: %#", async (isi, title, body) => {
    await catat(isi);
    expect(await sinkronPelanggaran(KINI)).toEqual({ diperiksa: 1, notifikasi_terkirim: 1 });
    expect(pesanDikirim()).toEqual([{ id_penghuni: "P-1", isi: { title, body, url: "/kamar/poin" } }]);
  });

  it("tidak mengirim dua kali, tapi putusan menyusul pemberitahuan baru", async () => {
    const id = await catat();
    await sinkronPelanggaran(KINI);
    kirim.mockClear();
    await sinkronPelanggaran(KINI);
    expect(pesanDikirim()).toEqual([]);

    await uji.db.update(pelanggaranPeraturan).set({ ...banding, status: "berlaku" });
    await sinkronPelanggaran(KINI);
    expect(pesanDikirim().map((p) => p.isi.title)).toEqual(["Banding ditolak"]);
    const guard = await uji.db.select().from(trPelanggaranSync);
    expect(guard.map((g) => [g.pelanggaranId, g.peristiwa]).sort()).toEqual([[id, "baru"], [id, "putusan"]]);
  });

  it("dua eksekusi paralel mengirim satu pesan", async () => {
    await catat();
    await Promise.all([sinkronPelanggaran(KINI), sinkronPelanggaran(KINI)]);
    expect(pesanDikirim()).toHaveLength(1);
  });

  it("belum diberlakukan: nol", async () => {
    await catat();
    await atur("poin_berlaku_sejak", "");
    expect(await sinkronPelanggaran(KINI)).toEqual({ diperiksa: 0, notifikasi_terkirim: 0 });
    expect(kirim).not.toHaveBeenCalled();
  });

  it("yang basi, tersembunyi, atau void tidak dikirim", async () => {
    await catat({ diberitahu_pada: "2027-01-08 09:00" }); // 49 jam lalu
    await catat({ ...banding, status: "berlaku", diputus_pada: "2027-01-02 10:00" }); // 8 hari lalu
    await catat({ void_pada: "2027-01-09 10:00" });
    await catat({ ...banding, status: "berlaku", void_pada: "2027-01-09 10:00" });
    await catat({ diberitahu_pada: null });
    await catat({ diberitahu_pada: "" });
    await catat({ status: null });
    await catat({ tanggal: "2026-12-31" });
    await catat({ status: "berlaku" }); // tanpa banding
    await catat({ keberatan_pada: "2027-01-09 10:00" }); // banding belum diputus
    expect(await sinkronPelanggaran(KINI)).toEqual({ diperiksa: 0, notifikasi_terkirim: 0 });
    expect(kirim).not.toHaveBeenCalled();
  });

  it("push gagal terkirim: penjaga tetap tercatat", async () => {
    await catat();
    kirim.mockResolvedValueOnce({ terkirim: 0 });
    expect(await sinkronPelanggaran(KINI)).toEqual({ diperiksa: 1, notifikasi_terkirim: 0 });
    expect(await uji.db.select().from(trPelanggaranSync)).toHaveLength(1);
  });

  it("dua belas catatan diproses 10 lalu 2", async () => {
    for (let i = 0; i < 12; i++) await catat();
    await sinkronPelanggaran(KINI);
    expect(pesanDikirim()).toHaveLength(10);
    kirim.mockClear();
    await sinkronPelanggaran(KINI);
    expect(pesanDikirim()).toHaveLength(2);
  });
});
