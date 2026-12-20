import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buatDbUji } from "./helpers/db-uji";
import { invoiceSewa, occupancyHistory, tenantComplain, trComplainSync } from "@/db/schema";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  return { db: uji.db };
});
type Pesan = { id_penghuni: string; isi: { title: string; body: string; url?: string } };
const kirim = vi.fn(async (pesan: Pesan[]) => ({ terkirim: pesan.length }));
vi.mock("@/lib/push", () => ({ kirimKePenghuniBanyak: kirim }));

let db: typeof import("@/db").db;
let jobs: typeof import("@/lib/jobs");

const pesanDikirim = () => kirim.mock.calls.flatMap(([pesan]) => pesan);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-04T05:00:00Z"));
  ({ db } = await import("@/db"));
  jobs = await import("@/lib/jobs");
});
afterAll(() => vi.useRealTimers());
beforeEach(() => {
  kirim.mockClear();
});

describe("batas per putaran: pengingat jatuh tempo", () => {
  it("dua belas pengingat diproses 10 lalu 2 lalu 0, tanpa pengiriman dobel", async () => {
    for (let i = 0; i < 12; i++) {
      const id = `R${i}`;
      await db.insert(occupancyHistory).values({ id_penghuni: id, nama: id, no_kamar: "1", tanggal_mulai: "2026-01-01" });
      await db.insert(invoiceSewa).values({
        no_inv: `INV-${id}`, id_penghuni: id, nama: id, no_kamar: "1",
        periode_akhir: "2026-11-07", tanggal_pembayaran: "2026-10-08", grand_total: 1_000_000,
      });
    }

    await jobs.jalankanPengingatJatuhTempo();
    expect(kirim).toHaveBeenCalledTimes(1);
    const putaran1 = pesanDikirim().map((p) => p.id_penghuni);
    expect(putaran1).toHaveLength(10);

    kirim.mockClear();
    await jobs.jalankanPengingatJatuhTempo();
    const putaran2 = pesanDikirim().map((p) => p.id_penghuni);
    expect(putaran2).toHaveLength(2);

    kirim.mockClear();
    await jobs.jalankanPengingatJatuhTempo();
    expect(pesanDikirim()).toHaveLength(0);

    expect(new Set([...putaran1, ...putaran2]).size).toBe(12);
  });
});

describe("batas per putaran: status pengaduan", () => {
  it("dua belas perubahan status diproses 10 lalu 2 dengan isi pesan yang benar", async () => {
    for (let i = 0; i < 12; i++) {
      const id = `S${i}`;
      await db.insert(occupancyHistory).values({ id_penghuni: id, nama: id, no_kamar: "1", tanggal_mulai: "2026-01-01" });
      await db.insert(tenantComplain).values({
        id_complain: `CMP-${id}`, id_penghuni: id, category: "Listrik", title: `Lampu ${i}`, status: "Diproses", reported_at: "2026-11-01",
      });
      await db.insert(trComplainSync).values({ id_complain: `CMP-${id}`, last_status: "Menunggu" });
    }

    await jobs.sinkronStatusPengaduan();
    expect(kirim).toHaveBeenCalledTimes(1);
    const putaran1 = pesanDikirim();
    expect(putaran1).toHaveLength(10);
    for (const p of putaran1) {
      expect(p.isi.title).toBe("Pengaduan Diproses");
      expect(p.isi.url).toBe(`/pengaduan/CMP-${p.id_penghuni}`);
      expect(p.isi.body).toMatch(/^Lampu \d+$/);
    }

    kirim.mockClear();
    await jobs.sinkronStatusPengaduan();
    expect(pesanDikirim()).toHaveLength(2);

    kirim.mockClear();
    await jobs.sinkronStatusPengaduan();
    expect(pesanDikirim()).toHaveLength(0);
  });

  it("pengaduan yang baru pertama kali dicatat tidak mengirim pesan", async () => {
    await db.insert(occupancyHistory).values({ id_penghuni: "T1", nama: "T1", no_kamar: "1", tanggal_mulai: "2026-01-01" });
    await db.insert(tenantComplain).values({
      id_complain: "CMP-T1", id_penghuni: "T1", category: "Air", title: "Air mati", status: "Menunggu", reported_at: "2026-11-02",
    });
    const hasil = await jobs.sinkronStatusPengaduan();
    expect(pesanDikirim()).toHaveLength(0);
    expect(hasil.pertama_kali_dicatat).toBe(1);
  });
});

describe("kueri penjaga pengingat", () => {
  it("pengingat yang sudah tercatat tidak menyisipkan penjaga lagi di putaran berikutnya", async () => {
    for (let i = 0; i < 4; i++) {
      const id = `K${i}`;
      await db.insert(occupancyHistory).values({ id_penghuni: id, nama: id, no_kamar: "1", tanggal_mulai: "2026-01-01" });
      await db.insert(invoiceSewa).values({
        no_inv: `INV-${id}`, id_penghuni: id, nama: id, no_kamar: "1",
        periode_akhir: "2026-11-07", tanggal_pembayaran: "2026-10-08", grand_total: 1_000_000,
      });
    }
    const sisipan = vi.spyOn(uji.client, "execute");
    const hitung = () =>
      sisipan.mock.calls.filter(([stmt]) => /insert\s+into\s+"tr_invoice_reminder_sync"/i.test(typeof stmt === "string" ? stmt : (stmt as { sql: string }).sql)).length;

    await jobs.jalankanPengingatJatuhTempo();
    expect(hitung()).toBe(4);

    sisipan.mockClear();
    await jobs.jalankanPengingatJatuhTempo();
    expect(hitung()).toBe(0);
    expect(pesanDikirim().filter((p) => p.id_penghuni.startsWith("K"))).toHaveLength(4);
    sisipan.mockRestore();
  });
});
