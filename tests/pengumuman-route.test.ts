import { beforeEach, describe, expect, it, vi } from "vitest";

const getPenghuniAktif = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tenant", () => ({ getPenghuniAktif }));
vi.mock("@/lib/board", () => ({
  getPengumuman: async () => [{ id: "1", title: "rahasia" }],
  getPengumumanById: async () => ({ id: "1", title: "rahasia" }),
}));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: null }) }));
vi.mock("@/db", () => ({ db: {} }));

const ID = "3f8b6c1a-2d4e-4f6a-9b1c-7e5d3a2f1c0b";

async function daftar() {
  const { GET } = await import("@/app/api/announcements/route");
  return GET(new Request("http://x/api/announcements"));
}
async function detail() {
  const { GET } = await import("@/app/api/announcements/[id]/route");
  return GET(new Request("http://x"), { params: Promise.resolve({ id: ID }) });
}

beforeEach(() => getPenghuniAktif.mockReset());

describe("API pengumuman", () => {
  it("menolak yang bukan penghuni aktif", async () => {
    getPenghuniAktif.mockResolvedValue(null);
    for (const res of [await daftar(), await detail()]) {
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain("rahasia");
    }
  });

  it("melayani penghuni aktif", async () => {
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "A" });
    expect((await daftar()).status).toBe(200);
    expect((await detail()).status).toBe(200);
  });
});
