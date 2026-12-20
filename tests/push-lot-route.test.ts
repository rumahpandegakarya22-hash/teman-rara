import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HasilLot } from "@/lib/push";

const kirimLot = vi.hoisted(() =>
  vi.fn<(daftar: unknown[]) => Promise<HasilLot>>(async () => ({ terkirim: 2, mati: ["https://x/mati"] })),
);
vi.mock("@/lib/push", () => ({ kirimLot }));

const entri = (i = 0) => ({
  langganan: { endpoint: `https://push.example/${i}`, p256dh: "p", auth: "a" },
  isi: { title: "Pengumuman baru", body: "Isi", url: "/" },
});

async function panggil(opsi: { auth?: string; body?: unknown; mentah?: string } = {}) {
  const { POST } = await import("@/app/api/push/lot/route");
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opsi.auth) headers.authorization = opsi.auth;
  const body = opsi.mentah ?? JSON.stringify(opsi.body ?? { daftar: [entri()] });
  return POST(new Request("http://x/api/push/lot", { method: "POST", headers, body }));
}

describe("POST /api/push/lot", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "rahasia";
    kirimLot.mockClear();
  });

  it("menolak permintaan tanpa rahasia atau dengan rahasia salah tanpa mengirim apa pun", async () => {
    expect((await panggil()).status).toBe(401);
    expect((await panggil({ auth: "Bearer salah" })).status).toBe(401);
    expect(kirimLot).not.toHaveBeenCalled();
  });

  it("menolak semua permintaan bila CRON_SECRET tidak diset di server", async () => {
    delete process.env.CRON_SECRET;
    expect((await panggil({ auth: "Bearer " })).status).toBe(401);
    expect((await panggil({ auth: "Bearer undefined" })).status).toBe(401);
    expect(kirimLot).not.toHaveBeenCalled();
  });

  it("menolak body yang bukan JSON, daftar kosong, lebih dari 10 entri, dan endpoint bukan URL", async () => {
    const auth = "Bearer rahasia";
    expect((await panggil({ auth, mentah: "bukan json" })).status).toBe(400);
    expect((await panggil({ auth, body: { daftar: [] } })).status).toBe(400);
    expect((await panggil({ auth, body: { daftar: Array.from({ length: 11 }, (_, i) => entri(i)) } })).status).toBe(400);
    const rusak = entri();
    rusak.langganan.endpoint = "bukan-url";
    expect((await panggil({ auth, body: { daftar: [rusak] } })).status).toBe(400);
    expect(kirimLot).not.toHaveBeenCalled();
  });

  it("memproses sepuluh entri sah dalam satu panggilan dan mengembalikan hasilnya", async () => {
    const daftar = Array.from({ length: 10 }, (_, i) => entri(i));
    const res = await panggil({ auth: "Bearer rahasia", body: { daftar } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ terkirim: 2, mati: ["https://x/mati"] });
    expect(kirimLot).toHaveBeenCalledTimes(1);
    expect(kirimLot.mock.calls[0][0]).toHaveLength(10);
  });
});
