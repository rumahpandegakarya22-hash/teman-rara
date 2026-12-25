import { afterEach, describe, expect, it, vi } from "vitest";
import { turnstileSiteKey, verifikasiTurnstile } from "@/lib/turnstile";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const aktifkan = () => {
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
};

describe("turnstile", () => {
  it("dilewati bila salah satu kunci kosong", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    expect(turnstileSiteKey()).toBeNull();
    expect(await verifikasiTurnstile(null, "1.1.1.1")).toBe(true);
  });

  it("menolak token kosong, token yang ditolak Cloudflare, dan gangguan jaringan", async () => {
    aktifkan();
    expect(await verifikasiTurnstile(null, "1.1.1.1")).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ success: false })));
    expect(await verifikasiTurnstile("t", "1.1.1.1")).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("putus"))));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await verifikasiTurnstile("t", "1.1.1.1")).toBe(false);
  });

  it("menerima token yang diakui Cloudflare", async () => {
    aktifkan();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ success: true })));
    expect(await verifikasiTurnstile("t", "1.1.1.1")).toBe(true);
  });
});
