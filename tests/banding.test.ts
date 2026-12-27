import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buatDbUji } from "./helpers/db-uji";
import { appConfig, auditLog, occupancyHistory, pelanggaranPeraturan, trRateLimit } from "@/db/schema";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  return { db: uji.db };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const telegram = vi.fn<(teks: string) => Promise<{ ok: boolean }>>(async () => ({ ok: true }));
vi.mock("@/lib/telegram", async (asli) => ({
  ...(await asli<typeof import("@/lib/telegram")>()),
  kirimTelegram: telegram,
}));
const getPenghuniAktif = vi.fn();
vi.mock("@/lib/tenant", () => ({ getPenghuniAktif }));

const { ajukanBanding } = await import("@/app/kamar/poin/actions");

const SAYA = "P-1";
const ALASAN = "Saya sedang di luar kota hari itu.";

// 2027-01-10 10:00 WIB
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2027-01-10T03:00:00Z"));
afterAll(() => vi.useRealTimers());

async function catat(isi: Partial<typeof pelanggaranPeraturan.$inferInsert> = {}) {
  const [baris] = await uji.db
    .insert(pelanggaranPeraturan)
    .values({
      id_penghuni: SAYA,
      tanggal: "2027-01-08",
      jenis: "Jam malam",
      deskripsi: "Pulang lewat jam",
      kode: "R1",
      status: "dicatat",
      diberitahu_pada: "2027-01-09 09:00",
      ...isi,
    })
    .returning({ id: pelanggaranPeraturan.id });
  return baris.id;
}

const ambil = async (id: number) =>
  (await uji.db.select().from(pelanggaranPeraturan).where(eq(pelanggaranPeraturan.id, id)))[0];

function kirim(id: number | string, alasan = ALASAN) {
  const f = new FormData();
  f.set("id", String(id));
  f.set("alasan", alasan);
  return ajukanBanding({}, f);
}

beforeAll(async () => {
  await uji.db
    .insert(occupancyHistory)
    .values([SAYA, "P-2"].map((id) => ({ id_penghuni: id, nama: id, no_kamar: id, tanggal_mulai: "2026-01-01" })));
  await uji.db.insert(appConfig).values([
    { key: "poin_berlaku_sejak", value: "2027-01-01" },
    { key: "poin_jam_keberatan", value: "48" },
  ]);
});

beforeEach(async () => {
  await uji.db.delete(pelanggaranPeraturan);
  await uji.db.delete(auditLog);
  await uji.db.delete(trRateLimit);
  telegram.mockClear();
  getPenghuniAktif.mockResolvedValue({ id_penghuni: SAYA, nama: "Rara", no_kamar: 7 });
});

describe("ajukanBanding", () => {
  it("menyimpan, mencatat audit, dan memberi tahu pengelola", async () => {
    const id = await catat();
    expect(await kirim(id, `  ${ALASAN}  `)).toEqual({ sukses: true });
    expect(await ambil(id)).toMatchObject({
      keberatan_pada: "2027-01-10 10:00",
      keberatan_alasan: ALASAN,
      status: "dicatat",
    });
    const audit = await uji.db.select().from(auditLog);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      ts: "2027-01-10T03:00:00.000Z",
      role: "penghuni",
      module_id: "pelanggaran-peraturan",
      action: "UPDATE",
      status: "sukses",
      row_ref: id,
    });
    const teks = telegram.mock.calls[0][0];
    for (const isi of ["Rara", "7", "R1"]) expect(teks).toContain(isi);
  });

  it.each([
    ["milik orang lain", { id_penghuni: "P-2" }],
    ["belum diberitahu", { diberitahu_pada: null }],
    ["diberitahu kosong", { diberitahu_pada: "" }],
    ["lewat batas", { diberitahu_pada: "2027-01-08 10:00" }],
    ["void", { void_pada: "2027-01-09 10:00" }],
    ["sudah berlaku", { status: "berlaku" as const }],
    ["sebelum poin berlaku", { tanggal: "2026-12-31" }],
  ])("ditolak: %s", async (_, isi) => {
    const id = await catat(isi);
    const sebelum = await ambil(id);
    expect((await kirim(id)).error).toContain("tidak bisa dibanding");
    expect(await ambil(id)).toEqual(sebelum);
    expect(await uji.db.select().from(auditLog)).toHaveLength(0);
    expect(telegram).not.toHaveBeenCalled();
  });

  it("ditolak bila poin belum diberlakukan", async () => {
    const id = await catat();
    const sejak = eq(appConfig.key, "poin_berlaku_sejak");
    await uji.db.update(appConfig).set({ value: "" }).where(sejak);
    expect((await kirim(id)).error).toContain("tidak bisa dibanding");
    await uji.db.update(appConfig).set({ value: "2027-01-01" }).where(sejak);
    expect((await ambil(id)).keberatan_pada).toBeNull();
  });

  it("kirim kedua ditolak, alasan pertama tetap", async () => {
    const id = await catat();
    await kirim(id);
    expect((await kirim(id, "Alasan kedua yang lain sama sekali")).error).toBeTruthy();
    expect((await ambil(id)).keberatan_alasan).toBe(ALASAN);
  });

  it("panjang alasan 10-500", async () => {
    const id = await catat();
    for (const alasan of ["a".repeat(9), "a".repeat(501), "   pendek   "]) {
      expect((await kirim(id, alasan)).error).toMatch(/Alasan/);
    }
    expect((await ambil(id)).keberatan_pada).toBeNull();
    // Baris baru dari textarea terkirim sebagai CRLF, dihitung satu karakter.
    expect(await kirim(id, "a".repeat(498) + "\r\nb")).toEqual({ sukses: true });
  });

  it("percobaan ke-6 dalam satu jam ditolak", async () => {
    for (let i = 0; i < 5; i++) await kirim(9999);
    const id = await catat();
    expect((await kirim(id)).error).toContain("Terlalu banyak");
    expect((await ambil(id)).keberatan_pada).toBeNull();
  });
});
