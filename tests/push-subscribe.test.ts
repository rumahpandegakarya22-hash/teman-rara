import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buatDbUji } from "./helpers/db-uji";
import { occupancyHistory, trPushSubscription, trRateLimit } from "@/db/schema";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  return { db: uji.db };
});

const getPenghuniAktif = vi.hoisted(() => vi.fn<() => Promise<{ id_penghuni: string } | null>>());
vi.mock("@/lib/tenant", () => ({ getPenghuniAktif }));

const ENDPOINT = "https://push.example/abc";
const badan = { endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } };

async function daftar(body: unknown = badan) {
  const { POST } = await import("@/app/api/push/subscribe/route");
  return POST(new Request("http://x/api/push/subscribe", { method: "POST", body: JSON.stringify(body) }));
}
const baris = async (endpoint = ENDPOINT) =>
  (await uji.db.select().from(trPushSubscription).where(eq(trPushSubscription.endpoint, endpoint)))[0];

beforeAll(async () => {
  await import("@/db");
  for (const id of ["A", "B"]) {
    await uji.db.insert(occupancyHistory).values({ id_penghuni: id, nama: id, no_kamar: "1", tanggal_mulai: "2026-01-01" });
  }
});
beforeEach(async () => {
  getPenghuniAktif.mockReset();
  await uji.db.delete(trPushSubscription);
  await uji.db.delete(trRateLimit);
});

describe("POST /api/push/subscribe", () => {
  it("menautkan perangkat ke penghuni yang sedang masuk", async () => {
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "A" });
    expect((await daftar()).status).toBe(201);
    expect((await baris()).id_penghuni).toBe("A");
  });

  it("tanpa sesi penghuni tidak bisa mengubah tautan ke penghuni", async () => {
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "A" });
    await daftar();
    getPenghuniAktif.mockResolvedValue(null);
    expect((await daftar()).status).toBe(401);
    expect((await baris()).id_penghuni).toBe("A");
  });

  it("pendaftaran ulang oleh penghuni lain memindahkan tautan dan mengaktifkan kembali perangkat", async () => {
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "A" });
    await daftar();
    await uji.db.update(trPushSubscription).set({ deleted_at: "2026-12-01T00:00:00Z" }).where(eq(trPushSubscription.endpoint, ENDPOINT));
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "B" });
    await daftar();
    const b = await baris();
    expect(b.id_penghuni).toBe("B");
    expect(b.deleted_at).toBeNull();
  });

  it("menolak tamu tanpa menyimpan apa pun", async () => {
    getPenghuniAktif.mockResolvedValue(null);
    expect((await daftar()).status).toBe(401);
    expect(await baris()).toBeUndefined();
  });

  it("membatasi 20 pendaftaran perangkat per jam per penghuni", async () => {
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "B" });
    await uji.db.delete(trRateLimit);
    for (let i = 0; i < 20; i++) expect((await daftar()).status).toBe(201);
    expect((await daftar()).status).toBe(429);
  });

  it("menolak body yang tidak valid", async () => {
    getPenghuniAktif.mockResolvedValue(null);
    expect((await daftar({ endpoint: "bukan-url", keys: { p256dh: "p", auth: "a" } })).status).toBe(400);
    expect((await daftar({ endpoint: ENDPOINT })).status).toBe(400);
  });
});

describe("DELETE /api/push/subscribe", () => {
  async function lepas() {
    const { DELETE } = await import("@/app/api/push/subscribe/route");
    return DELETE(new Request("http://x", { method: "DELETE", body: JSON.stringify({ endpoint: ENDPOINT }) }));
  }

  it("hanya pemilik yang bisa melepas perangkatnya", async () => {
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "A" });
    await daftar();
    getPenghuniAktif.mockResolvedValue(null);
    expect((await lepas()).status).toBe(401);
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "B" });
    await lepas();
    expect((await baris()).deleted_at).toBeNull();
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "A" });
    expect((await lepas()).status).toBe(200);
    expect((await baris()).deleted_at).not.toBeNull();
  });
});
