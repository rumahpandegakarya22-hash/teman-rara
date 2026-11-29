import { afterEach, describe, expect, it, vi } from "vitest";
import { DrizzleQueryError } from "drizzle-orm";
import { anonimSiap, kodeSamaran, pesanAman } from "@/lib/anonim";
import {
  beridentitas,
  JENIS_MASUKAN,
  KALIMAT_ANONIM,
  keCategory,
  SUBKATEGORI,
  teksKategori,
} from "@/lib/kategori";

const SECRET = "s".repeat(32);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("aturan kategori", () => {
  it("daftar subkategori dan kalimat persis", () => {
    expect(SUBKATEGORI).toEqual({
      "Fasilitas Umum": ["Listrik", "Air", "Keamanan", "Kebersihan", "Pelayanan", "Lainnya"],
      "Fasilitas Kamar": ["Listrik", "Internet", "AC", "Furniture Kamar", "Lainnya"],
    });
    expect(KALIMAT_ANONIM).toBe(
      "Semua jenis feedback bersifat anonim kecuali pelaporan (komplain) dalam fasilitas kamar.",
    );
  });

  it("beridentitas hanya untuk Komplain Fasilitas Kamar yang subkategorinya valid", () => {
    for (const s of SUBKATEGORI["Fasilitas Kamar"]) {
      expect(beridentitas("Komplain", "Fasilitas Kamar", s)).toBe(true);
    }
    for (const s of SUBKATEGORI["Fasilitas Umum"]) {
      expect(beridentitas("Komplain", "Fasilitas Umum", s)).toBe(false);
    }
    for (const jenis of JENIS_MASUKAN.filter((j) => j !== "Komplain")) {
      for (const s of SUBKATEGORI["Fasilitas Kamar"]) {
        expect(beridentitas(jenis, "Fasilitas Kamar", s)).toBe(false);
        expect(beridentitas(jenis, null, s)).toBe(false);
      }
    }
    expect(beridentitas("Komplain", "Fasilitas Kamar", "Air")).toBe(false);
    expect(beridentitas("Komplain", null, "AC")).toBe(false);
  });

  it("keCategory memetakan subkategori ke nilai CHECK(category)", () => {
    expect(keCategory("Furniture Kamar")).toBe("Fasilitas");
    expect(keCategory("Kebersihan")).toBe("kebersihan");
    expect(keCategory("AC")).toBe("AC");
    expect(keCategory("Perabot")).toBeNull();
  });

  it("teksKategori", () => {
    expect(
      teksKategori({
        kelompok: "Fasilitas Kamar",
        subkategori: "Lainnya",
        kategori_lainnya: "gorden",
        category: "Lainnya",
      }),
    ).toBe("Fasilitas Kamar · Lainnya: gorden");
    expect(teksKategori({ kelompok: null, subkategori: "Air", category: "Air" })).toBe("Air");
    expect(teksKategori({ category: "kebersihan" })).toBe("Kebersihan");
  });
});

describe("kodeSamaran", () => {
  it("64 heksadesimal, stabil, beda per masukan dan per penghuni", async () => {
    vi.stubEnv("ANONIM_SECRET", SECRET);
    expect(anonimSiap()).toBe(true);
    const kode = await kodeSamaran("P1", "M1");
    expect(kode).toMatch(/^[0-9a-f]{64}$/);
    expect(await kodeSamaran("P1", "M1")).toBe(kode);
    expect(await kodeSamaran("P1", "M2")).not.toBe(kode);
    expect(await kodeSamaran("P2", "M1")).not.toBe(kode);
  });

  it.each(["", "s".repeat(31)])("reject bila secret %j", async (secret) => {
    vi.stubEnv("ANONIM_SECRET", secret);
    expect(anonimSiap()).toBe(false);
    await expect(kodeSamaran("P1", "M1")).rejects.toThrow("ANONIM_SECRET");
  });
});

describe("pesanAman", () => {
  it("memuat pesan cause tanpa parameter query", () => {
    const pesan = pesanAman(
      new DrizzleQueryError("insert ...", ["RAHASIA"], new Error("SQLITE_CONSTRAINT")),
    );
    expect(pesan).toContain("SQLITE_CONSTRAINT");
    expect(pesan).not.toContain("RAHASIA");
  });

  it("tanpa cause hanya nama", () => {
    expect(pesanAman(new Error("x RAHASIA"))).toBe("Error");
    expect(pesanAman("x RAHASIA")).toBe("Error");
  });
});
