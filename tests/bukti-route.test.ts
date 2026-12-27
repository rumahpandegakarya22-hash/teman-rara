import { beforeEach, describe, expect, it, vi } from "vitest";

const getPenghuniAktif = vi.fn();
const getBuktiUrl = vi.fn();
const ambilGambar = vi.fn();
vi.mock("@/lib/tenant", () => ({ getPenghuniAktif }));
vi.mock("@/lib/poin/penghuni", () => ({ getBuktiUrl }));
vi.mock("@/lib/storage", () => ({ ambilGambar, TIPE_DIIZINKAN: ["image/jpeg", "image/png", "application/pdf"] }));

const DRIVE = "https://drive.google.com/file/d/AbC_123-xyz99/view";
const panggil = async (id = "7") => {
  const { GET } = await import("@/app/api/pelanggaran/[id]/bukti/route");
  return GET(new Request("http://x"), { params: Promise.resolve({ id }) });
};

beforeEach(() => {
  vi.resetAllMocks();
  getPenghuniAktif.mockResolvedValue({ id_penghuni: "A" });
  getBuktiUrl.mockResolvedValue(DRIVE);
  ambilGambar.mockResolvedValue({ buffer: Buffer.from("isi"), mime: "image/png" });
});

describe("GET /api/pelanggaran/[id]/bukti", () => {
  it("403 tanpa sesi", async () => {
    getPenghuniAktif.mockResolvedValue(null);
    expect((await panggil()).status).toBe(403);
    expect(getBuktiUrl).not.toHaveBeenCalled();
    expect(ambilGambar).not.toHaveBeenCalled();
  });

  it.each(["abc", "1.5", "-1", "", "9999999999"])("400 untuk id '%s'", async (id) => {
    expect((await panggil(id)).status).toBe(400);
    expect(getBuktiUrl).not.toHaveBeenCalled();
  });

  it("404 bila catatan tidak tampil bagi penghuni ini", async () => {
    getBuktiUrl.mockResolvedValue(null);
    expect((await panggil()).status).toBe(404);
    expect(getBuktiUrl).toHaveBeenCalledWith("A", 7);
    expect(ambilGambar).not.toHaveBeenCalled();
  });

  it.each([
    DRIVE,
    "https://drive.google.com/open?id=AbC_123-xyz99",
    "https://docs.google.com/uc?export=view&id=AbC_123-xyz99",
  ])("200 untuk %s", async (url) => {
    getBuktiUrl.mockResolvedValue(url);
    const res = await panggil();
    expect(res.status).toBe(200);
    expect(ambilGambar).toHaveBeenCalledWith("AbC_123-xyz99");
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Content-Disposition")).toBe("inline");
    expect(await res.text()).toBe("isi");
  });

  it.each([
    "https://evil.example/file/d/AbC_123-xyz99/view",
    "https://drive.google.com.evil.example/file/d/AbC_123-xyz99/view",
    "https://drive.google.com/drive/folders/AbC_123-xyz99",
    "https://drive.google.com/open?id=../../about",
    `https://drive.google.com/file/d/r2_penghuni_${"c".repeat(32)}/view`,
    "bukan url",
    "-",
  ])("404 tanpa mengambil berkas untuk %s", async (url) => {
    getBuktiUrl.mockResolvedValue(url);
    expect((await panggil()).status).toBe(404);
    expect(ambilGambar).not.toHaveBeenCalled();
  });

  it("404 untuk tipe yang tidak diizinkan", async () => {
    ambilGambar.mockResolvedValue({ buffer: Buffer.from("<script>"), mime: "text/html" });
    expect((await panggil()).status).toBe(404);
  });

  it("404 bila pengambilan gagal", async () => {
    ambilGambar.mockRejectedValue(new Error("Drive meta gagal (404)"));
    expect((await panggil()).status).toBe(404);
  });
});
