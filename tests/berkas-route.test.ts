import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buatDbUji } from "./helpers/db-uji";
import { invoiceSewa, occupancyHistory, tenantComplain, trComplainPhoto, trPaymentProof } from "@/db/schema";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  return { db: uji.db };
});
const getPenghuniAktif = vi.fn();
vi.mock("@/lib/tenant", () => ({ getPenghuniAktif }));

const id = (jenis: string, huruf: string) => `r2_${jenis}_${huruf.repeat(32)}`;
const BUKTI = id("pembayaran-sewa", "a");
const FOTO = id("pengaduan", "b");
const IDENTITAS = id("penghuni", "c"); // tidak tercatat di tabel milik penghuni mana pun

const panggil = async (fileId: string, sebagai: string | null) => {
  getPenghuniAktif.mockResolvedValue(sebagai ? { id_penghuni: sebagai } : null);
  const { GET } = await import("@/app/api/berkas/[nama]/route");
  return GET(new Request("http://x"), { params: Promise.resolve({ nama: fileId }) });
};

beforeAll(async () => {
  await import("@/db");
  for (const p of ["A", "B"]) {
    await uji.db.insert(occupancyHistory).values({ id_penghuni: p, nama: p, no_kamar: "1", tanggal_mulai: "2026-01-01" });
  }
  const [tagihan] = await uji.db
    .insert(invoiceSewa)
    .values({ no_inv: "I1", id_penghuni: "A", nama: "A", no_kamar: "1", grand_total: 1 })
    .returning({ id: invoiceSewa.id });
  await uji.db.insert(trPaymentProof).values({ id_penghuni: "A", invoice_sewa_id: tagihan.id, file_url: `/api/berkas/${BUKTI}`, file_type: "image/png", file_size: 1 });
  await uji.db
    .insert(tenantComplain)
    .values({ id_complain: "C1", id_penghuni: "A", category: "Air", title: "t", status: "Menunggu" });
  await uji.db
    .insert(trComplainPhoto)
    .values({ id_complain: "C1", id_penghuni: "A", file_url: `/api/berkas/${FOTO}`, file_type: "image/png", file_size: 1 });
});

let ambil: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubEnv("R2_ACCOUNT_ID", "akun");
  vi.stubEnv("R2_ACCESS_KEY_ID", "kunci");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "rahasia");
  vi.stubEnv("R2_BUCKET", "bkt");
  ambil = vi.fn(async () => new Response("isi", { headers: { "content-type": "image/png" } }));
  vi.stubGlobal("fetch", ambil);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("GET /api/berkas/[nama] dengan berkas R2", () => {
  it.each([BUKTI, FOTO])("pemilik mendapat %s", async (fileId) => {
    const res = await panggil(fileId, "A");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(await res.text()).toBe("isi");
  });

  it.each([
    ["penghuni lain", BUKTI, "B"],
    ["penghuni lain", FOTO, "B"],
    ["tamu", BUKTI, null],
    ["scan identitas, bahkan oleh penghuni aktif", IDENTITAS, "A"],
  ] as const)("403 untuk %s tanpa menyentuh R2 (%s)", async (_siapa, fileId, sebagai) => {
    expect((await panggil(fileId, sebagai)).status).toBe(403);
    expect(ambil).not.toHaveBeenCalled();
  });
});
