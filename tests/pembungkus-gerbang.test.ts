import { describe, expect, it } from "vitest";
import { gerbangDiperlukan } from "@/lib/gerbang-push";

describe("gerbangDiperlukan", () => {
  it("aktif hanya bila GERBANG_PUSH bernilai 1 dan penghuni aktif", () => {
    expect(gerbangDiperlukan("1", "aktif")).toBe(true);
  });

  it("mati bila saklar tidak diset atau bukan 1", () => {
    expect(gerbangDiperlukan(undefined, "aktif")).toBe(false);
    expect(gerbangDiperlukan("0", "aktif")).toBe(false);
    expect(gerbangDiperlukan("", "aktif")).toBe(false);
    expect(gerbangDiperlukan("true", "aktif")).toBe(false);
  });

  it("tidak pernah menggerbang pengguna yang bukan penghuni aktif", () => {
    for (const status of ["tamu", "belum_klaim", "berakhir"]) {
      expect(gerbangDiperlukan("1", status)).toBe(false);
    }
  });
});
