import { beforeEach, describe, expect, it, vi } from "vitest";

const kontrakAktif = vi.fn();
vi.mock("@/lib/kontrak", () => ({ kontrakAktif, NAMA_KONTRAK: "kontrak-sewa" }));
vi.mock("@/lib/google", () => ({ getAccessToken: async () => "token" }));
const cobaPakai = vi.hoisted(() => vi.fn(async () => ({ ok: true, sisa: 1 })));
vi.mock("@/lib/rate-limit", () => ({ cobaPakai }));

const minta = () => new Request("http://x/api/kontrak");

describe("GET /api/kontrak", () => {
  beforeEach(() => {
    process.env.DRIVE_FOLDER_DOKUMEN_INTERNAL = "folder1";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("alt=media") ? new Response("%PDF-isi") : Response.json({ files: [{ id: "abc" }] }),
      ),
    );
  });

  it("404 saat fitur mati, PDF saat aktif (tanpa login)", async () => {
    const { GET } = await import("@/app/api/kontrak/route");
    kontrakAktif.mockResolvedValue(false);
    expect((await GET(minta())).status).toBe(404);
    kontrakAktif.mockResolvedValue(true);
    const res = await GET(minta());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
  });

  it("429 saat melewati batas, tanpa memanggil Drive", async () => {
    const { GET } = await import("@/app/api/kontrak/route");
    cobaPakai.mockResolvedValueOnce({ ok: false, sisa: 0 });
    vi.mocked(fetch).mockClear();
    expect((await GET(minta())).status).toBe(429);
    expect(fetch).not.toHaveBeenCalled();
  });
});
