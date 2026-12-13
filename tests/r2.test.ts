import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const foto = () => new File([PNG], "a.png", { type: "image/png" });
const ID = `r2_penghuni_${"a".repeat(32)}`;

let panggilan: Request[];
let balasan: (req: Request) => Response;

// FOLDER Drive dibaca saat modul dimuat, jadi env harus siap sebelum import.
async function muat(r2: boolean) {
  vi.resetModules();
  for (const [k, v] of Object.entries({
    R2_ACCOUNT_ID: r2 ? "akun" : "",
    R2_ACCESS_KEY_ID: r2 ? "kunci" : "",
    R2_SECRET_ACCESS_KEY: r2 ? "rahasia" : "",
    R2_BUCKET: r2 ? "bkt" : "",
    R2_ENDPOINT: "",
    GOOGLE_CLIENT_ID: "g",
    GOOGLE_CLIENT_SECRET: "g",
    GOOGLE_REFRESH_TOKEN: "g",
    DRIVE_FOLDER_BUKTI_PEMBAYARAN_SEWA: "f-sewa",
    DRIVE_FOLDER_PENGADUAN: "f-aduan",
    DRIVE_DOKUMEN_PENGHUNI: "f-penghuni",
    DRIVE_FOLDER_BUKTI_PEMBAYARAN_DP: "f-dp",
  })) {
    vi.stubEnv(k, v);
  }
  return import("@/lib/storage");
}

const drive = (req: Request) => {
  if (req.url.includes("oauth2")) return Response.json({ access_token: "t", expires_in: 3600 });
  if (req.url.includes("/upload/")) return Response.json({ id: "DriveFileId123" });
  if (req.url.includes("alt=media")) return new Response("isi-drive");
  return Response.json({ mimeType: "image/png" });
};

beforeEach(() => {
  panggilan = [];
  balasan = () => new Response(null);
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    panggilan.push(req);
    return balasan(req);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("unggah ke R2", () => {
  it.each([
    ["bukti", "pembayaran-sewa"],
    ["aduan", "pengaduan"],
    ["penghuni", "penghuni"],
    ["DP", "pembayaran-dp"],
  ] as const)("%s disimpan sebagai jenis %s dengan kunci <jenis>/<ID>", async (asal, jenis) => {
    const { simpanGambar } = await muat(true);
    const url = await simpanGambar(foto(), asal);

    const id = url.replace("/api/berkas/", "");
    expect(id).toMatch(new RegExp(`^r2_${jenis}_[0-9a-f]{32}$`));
    expect(panggilan).toHaveLength(1);
    expect(panggilan[0].method).toBe("PUT");
    expect(panggilan[0].url).toBe(`https://akun.r2.cloudflarestorage.com/bkt/${jenis}/${id}`);
    expect(panggilan[0].headers.get("content-type")).toBe("image/png");
    expect(panggilan[0].headers.get("authorization")).toContain("AWS4-HMAC-SHA256");
    expect(new Uint8Array(await panggilan[0].arrayBuffer())).toEqual(PNG);
  });

  it("R2_ENDPOINT mengganti alamat bawaan", async () => {
    const { simpanGambar } = await muat(true);
    vi.stubEnv("R2_ENDPOINT", "https://akun.eu.r2.cloudflarestorage.com");
    await simpanGambar(foto(), "aduan");
    expect(panggilan[0].url).toMatch(/^https:\/\/akun\.eu\.r2\.cloudflarestorage\.com\/bkt\/pengaduan\//);
  });

  it("menolak bila R2 menjawab gagal", async () => {
    const { simpanGambar } = await muat(true);
    balasan = () => new Response("ditolak", { status: 403 });
    await expect(simpanGambar(foto(), "bukti")).rejects.toThrow(/R2 .*403/);
  });

  it("env R2 kosong: tetap ke Drive", async () => {
    const { simpanGambar } = await muat(false);
    balasan = drive;
    expect(await simpanGambar(foto(), "bukti")).toBe("/api/berkas/DriveFileId123");
    expect(panggilan.every((r) => r.url.includes("googleapis.com"))).toBe(true);
  });
});

describe("ambil berkas", () => {
  it("ID r2_ dibaca dari R2 beserta tipenya", async () => {
    const { ambilGambar } = await muat(true);
    balasan = () => new Response("isi-r2", { headers: { "content-type": "application/pdf" } });
    const { buffer, mime } = await ambilGambar(ID);
    expect(buffer.toString()).toBe("isi-r2");
    expect(mime).toBe("application/pdf");
    expect(panggilan[0].url).toBe(`https://akun.r2.cloudflarestorage.com/bkt/penghuni/${ID}`);
  });

  it("ID lain tetap dibaca dari Drive walau R2 aktif", async () => {
    const { ambilGambar } = await muat(true);
    balasan = drive;
    expect((await ambilGambar("DriveFileId123")).buffer.toString()).toBe("isi-drive");
    expect(panggilan.every((r) => r.url.includes("googleapis.com"))).toBe(true);
  });

  it("objek yang tidak ada melempar error", async () => {
    const { ambilGambar } = await muat(true);
    balasan = () => new Response("NoSuchKey", { status: 404 });
    await expect(ambilGambar(ID)).rejects.toThrow(/404/);
  });
});
