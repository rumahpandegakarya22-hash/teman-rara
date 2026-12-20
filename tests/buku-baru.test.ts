import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buatDbUji } from "./helpers/db-uji";
import { invoiceSewa, occupancyHistory, payment } from "@/db/schema";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  // Pengganti view akt_tagihan_saldo milik Ops (view aslinya butuh tabel akt_* yang tidak direplika di sini).
  await uji.client.execute(`CREATE TABLE akt_tagihan_saldo (tagihan_id INTEGER PRIMARY KEY, nomor TEXT, id_penghuni TEXT,
    jenis TEXT, invoice_sewa_id INTEGER, periode_akhir TEXT, void_pada TEXT, total INTEGER, dibayar INTEGER, sisa INTEGER,
    jatuh_tempo_cicilan TEXT, nominal_cicilan INTEGER)`);
  await uji.client.execute(`CREATE TABLE akt_cicilan (id INTEGER PRIMARY KEY AUTOINCREMENT, tagihan_id INTEGER, id_penghuni TEXT,
    invoice_sewa_id INTEGER, jenis TEXT, tanggal TEXT, nominal INTEGER)`);
  return { db: uji.db };
});
const kirim = vi.fn(async (_id: string, _p: { title: string; body: string }) => ({ terkirim: 1 }));
// Cron kini mengirim satu larik pesan; dipecah per penerima agar pernyataan di bawah tetap memeriksa isi per penghuni.
const kirimBanyak = vi.fn(async (pesan: { id_penghuni: string; isi: { title: string; body: string } }[]) => {
  for (const p of pesan) await kirim(p.id_penghuni, p.isi);
  return { terkirim: pesan.length };
});
vi.mock("@/lib/push", () => ({ kirimKePenghuniBanyak: kirimBanyak }));

let tenant: typeof import("@/lib/tenant");
let jobs: typeof import("@/lib/jobs");
let urut = 0;

async function penghuni(id: string) {
  await uji.db.insert(occupancyHistory).values({ id_penghuni: id, nama: id, no_kamar: "1", tanggal_mulai: "2026-01-01" });
}
async function invoice(id_penghuni: string, v: { periode_akhir: string; grand_total?: number; tanggal_pembayaran?: string }) {
  const [r] = await uji.db
    .insert(invoiceSewa)
    .values({ id_penghuni, nama: id_penghuni, no_kamar: "1", no_inv: `INV-${++urut}`, grand_total: 1_000_000, ...v })
    .returning({ id: invoiceSewa.id });
  return r.id;
}
async function saldo(invoiceId: number, id_penghuni: string, total: number, dibayar: number, void_pada: string | null = null) {
  await uji.client.execute({
    sql: `INSERT INTO akt_tagihan_saldo (tagihan_id, nomor, id_penghuni, jenis, invoice_sewa_id, void_pada, total, dibayar, sisa)
          VALUES (?, ?, ?, 'sewa', ?, ?, ?, ?, ?)`,
    args: [invoiceId, `T-${invoiceId}`, id_penghuni, invoiceId, void_pada, total, dibayar, total - dibayar],
  });
}

describe("tagihan dari buku baru", () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-04T05:00:00Z"));
    await import("@/db");
    tenant = await import("@/lib/tenant");
  });
  afterAll(() => vi.useRealTimers());
  afterEach(() => vi.unstubAllEnvs());

  it("cicilan tampil sebagian dengan sisa dari view, bukan dari tabel payment", async () => {
    vi.stubEnv("BUKU_BARU", "1");
    await penghuni("B1");
    const id = await invoice("B1", { periode_akhir: "2026-11-30" });
    await saldo(id, "B1", 1_000_000, 400_000);
    expect(await tenant.getTagihanTerbaru("B1")).toMatchObject({ status: "sebagian", dibayar: 400_000, sisa: 600_000 });
  });

  it("cicilan memakai jatuh temponya sendiri, juga untuk invoice lama yang masa sewanya belum lewat", async () => {
    vi.stubEnv("BUKU_BARU", "1");
    await penghuni("B9");
    const lama = await invoice("B9", { periode_akhir: "2026-11-30" });
    await saldo(lama, "B9", 1_000_000, 400_000);
    await uji.client.execute({ sql: "UPDATE akt_tagihan_saldo SET jatuh_tempo_cicilan = '2026-11-03', nominal_cicilan = 300000 WHERE tagihan_id = ?", args: [lama] });
    expect(await tenant.getTagihanTerbaru("B9")).toMatchObject({ status: "sebagian", jatuh_tempo_cicilan: "2026-11-03", nominal_cicilan: 300_000 });
    // Invoice berikutnya sudah terbit: cicilan lama yang jatuh tempo tetap terlihat.
    await invoice("B9", { periode_akhir: "2026-12-31" });
    expect(await tenant.getTunggakanLama("B9")).toMatchObject([{ periode_akhir: "2026-11-03", sisa: 600_000 }]);
    // Sesudah cicilannya terbayar, tidak tampil lagi.
    await uji.client.execute({ sql: "UPDATE akt_tagihan_saldo SET dibayar = total, sisa = 0, jatuh_tempo_cicilan = NULL WHERE tagihan_id = ?", args: [lama] });
    expect(await tenant.getTunggakanLama("B9")).toEqual([]);
  });

  it("cicilan yang sudah dibayar dirinci satu per satu, dan cicilan non-sewa punya daftar sendiri", async () => {
    vi.stubEnv("BUKU_BARU", "1");
    await penghuni("B10");
    const id = await invoice("B10", { periode_akhir: "2026-11-30" });
    await saldo(id, "B10", 1_000_000, 400_000);
    await uji.client.execute({ sql: "INSERT INTO akt_cicilan (tagihan_id, invoice_sewa_id, jenis, tanggal, nominal) VALUES (?, ?, 'terima_tagihan', '2026-11-02', 400000)", args: [id, id] });
    expect((await tenant.getTagihanTerbaru("B10"))?.cicilan).toEqual([{ jenis: "terima_tagihan", tanggal: "2026-11-02", nominal: 400_000 }]);

    await uji.client.execute(`INSERT INTO akt_tagihan_saldo (tagihan_id, nomor, id_penghuni, jenis, total, dibayar, sisa, jatuh_tempo_cicilan)
      VALUES (9001, 'LSTR-1', 'B10', 'tambahan', 100000, 40000, 60000, '2026-11-09'), (9002, 'LSTR-2', 'B10', 'tambahan', 100000, 0, 100000, '2026-12-30')`);
    expect(await tenant.getCicilanLain("B10")).toEqual([{ nomor: "LSTR-1", jatuh_tempo: "2026-11-09", sisa: 60_000, dibayar: 40_000, nominal: null }]);
    await uji.client.execute("DELETE FROM akt_tagihan_saldo WHERE tagihan_id IN (9001, 9002)");
  });

  it("lunas bila sisa di view nol", async () => {
    vi.stubEnv("BUKU_BARU", "1");
    await penghuni("B2");
    const id = await invoice("B2", { periode_akhir: "2026-11-30", tanggal_pembayaran: "2026-11-01" });
    await saldo(id, "B2", 1_000_000, 1_000_000);
    expect(await tenant.getTagihanTerbaru("B2")).toMatchObject({ status: "lunas", sisa: 0 });
  });

  it("invoice tanpa baris di view (belum tersalin) memakai aturan lama", async () => {
    vi.stubEnv("BUKU_BARU", "1");
    await penghuni("B3");
    const id = await invoice("B3", { periode_akhir: "2026-11-30" });
    await uji.db.insert(payment).values({ id_payment: "P-B3", id_penghuni: "B3", invoice_sewa_id: id, amount: 250_000, status: "Paid" });
    expect(await tenant.getTagihanTerbaru("B3")).toMatchObject({ status: "sebagian", dibayar: 250_000, sisa: 750_000 });
    await penghuni("B4");
    await invoice("B4", { periode_akhir: "2026-10-15" });
    expect((await tenant.getTagihanTerbaru("B4"))?.status).toBe("nunggak");
  });

  it("BUKU_BARU kosong: view diabaikan", async () => {
    await penghuni("B5");
    const id = await invoice("B5", { periode_akhir: "2026-11-30" });
    await saldo(id, "B5", 1_000_000, 400_000);
    expect(await tenant.getTagihanTerbaru("B5")).toMatchObject({ status: "belum", dibayar: 0, sisa: 1_000_000 });
  });

  it("tagihan yang void di view tidak jadi tagihan terbaru", async () => {
    vi.stubEnv("BUKU_BARU", "1");
    await penghuni("B6");
    await invoice("B6", { periode_akhir: "2026-10-31" });
    const void_ = await invoice("B6", { periode_akhir: "2026-11-30" });
    await saldo(void_, "B6", 1_000_000, 0, "2026-11-02");
    expect((await tenant.getTagihanTerbaru("B6"))?.periode_akhir).toBe("2026-10-31");
  });

  it("tunggakan lama memakai sisa dari view", async () => {
    vi.stubEnv("BUKU_BARU", "1");
    await penghuni("B7");
    const lama = await invoice("B7", { periode_akhir: "2026-09-30", grand_total: 900_000 });
    await saldo(lama, "B7", 900_000, 300_000);
    await invoice("B7", { periode_akhir: "2026-11-30" });
    expect(await tenant.getTunggakanLama("B7")).toMatchObject([{ no_inv: expect.any(String), sisa: 600_000 }]);
  });
});

describe.each([["1"], [""]])("pengingat berakhirnya sewa (BUKU_BARU=%s)", (mode) => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await import("@/db");
    jobs = await import("@/lib/jobs");
  });
  afterAll(() => vi.useRealTimers());
  afterEach(() => { vi.unstubAllEnvs(); kirim.mockClear(); });
  const hari = (tgl: string) => { vi.stubEnv("BUKU_BARU", mode); vi.setSystemTime(new Date(`${tgl}T05:00:00Z`)); };

  it("sewa lunas berakhir 29 Jan diingatkan 22 Jan walau tagihan berikutnya sudah terbit; teks tanpa nominal", async () => {
    const id = `R1-${mode}`;
    await penghuni(id);
    await invoice(id, { periode_akhir: "2027-01-29", tanggal_pembayaran: "2026-12-28" });
    await invoice(id, { periode_akhir: "2027-02-28" });
    hari("2027-01-22");
    await jobs.jalankanPengingatJatuhTempo();
    expect(kirim).toHaveBeenCalledTimes(1);
    const [, pesan] = kirim.mock.calls[0];
    expect(pesan.body).toContain("H-7");
    expect(pesan.body).not.toMatch(/Rp|INV-/);
  });

  it("sudah bayar di muka sampai bulan berikutnya: tidak diingatkan di akhir periode lama", async () => {
    const id = `R2-${mode}`;
    await penghuni(id);
    await invoice(id, { periode_akhir: "2027-03-29", tanggal_pembayaran: "2027-02-01" });
    await invoice(id, { periode_akhir: "2027-02-28", tanggal_pembayaran: "2027-01-02" });
    hari("2027-02-21");
    await jobs.jalankanPengingatJatuhTempo();
    expect(kirim).not.toHaveBeenCalled();
  });

  it("hanya punya tagihan belum lunas: tidak ada jatuh tempo, tidak diingatkan", async () => {
    const id = `R3-${mode}`;
    await penghuni(id);
    await invoice(id, { periode_akhir: "2027-04-10" });
    hari("2027-04-07");
    await jobs.jalankanPengingatJatuhTempo();
    expect(kirim).not.toHaveBeenCalled();
  });

  it("telat 3 hari: tetap diingatkan bila belum ada pembayaran berikutnya", async () => {
    const id = `R4-${mode}`;
    await penghuni(id);
    await invoice(id, { periode_akhir: "2027-05-10", tanggal_pembayaran: "2027-04-09" });
    await invoice(id, { periode_akhir: "2027-06-10" });
    hari("2027-05-13");
    await jobs.jalankanPengingatJatuhTempo();
    expect(kirim).toHaveBeenCalledTimes(1);
    expect(kirim.mock.calls[0][1].body).toContain("telat 3 hari");
  });
});

describe("pengingat cicilan (BUKU_BARU)", () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await import("@/db");
    jobs = await import("@/lib/jobs");
  });
  afterAll(() => vi.useRealTimers());
  afterEach(() => { vi.unstubAllEnvs(); kirim.mockClear(); });

  it("diingatkan terhadap jatuh tempo cicilan, sewa maupun bukan, sekali per titik; pengingat sewanya tidak dobel", async () => {
    vi.stubEnv("BUKU_BARU", "1");
    vi.setSystemTime(new Date("2027-07-07T05:00:00Z"));
    await uji.client.execute("DELETE FROM akt_tagihan_saldo");
    await penghuni("C1");
    // Sewa lunas berakhir 10 Jul (H-3), periode berikutnya dicicil dengan jatuh tempo 14 Jul (H-7).
    await invoice("C1", { periode_akhir: "2027-07-10", tanggal_pembayaran: "2027-06-09" });
    const berikut = await invoice("C1", { periode_akhir: "2027-08-10" });
    await uji.client.execute({ sql: `INSERT INTO akt_tagihan_saldo (tagihan_id, nomor, id_penghuni, jenis, invoice_sewa_id, periode_akhir, total, dibayar, sisa, jatuh_tempo_cicilan)
      VALUES (8001, 'INV-C', 'C1', 'sewa', ?, '2027-08-10', 1000000, 400000, 600000, '2027-07-14'), (8002, 'LSTR-C', 'C1', 'tambahan', NULL, NULL, 50000, 10000, 40000, '2027-07-07')`, args: [berikut] });

    await jobs.jalankanPengingatJatuhTempo();
    await jobs.jalankanPengingatJatuhTempo();
    expect(kirim.mock.calls.map(([, p]) => p.body.match(/\((.+?)\)/)?.[1]).sort()).toEqual(["H-7", "hari ini"]);
    expect(kirim.mock.calls.every(([, p]) => p.title === "Pengingat cicilan" && !/Rp|INV-|LSTR-/.test(p.body))).toBe(true);

    // Jadwal baru pada tagihan yang sama diingatkan lagi.
    kirim.mockClear();
    await uji.client.execute("UPDATE akt_tagihan_saldo SET jatuh_tempo_cicilan = '2027-07-10' WHERE tagihan_id = 8001");
    await jobs.jalankanPengingatJatuhTempo();
    expect(kirim).toHaveBeenCalledTimes(1);
    expect(kirim.mock.calls[0][1].body).toContain("H-3");
  });
});
