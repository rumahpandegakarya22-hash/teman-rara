import { describe, expect, it } from "vitest";
import { cocok, POLA_EMAIL, POLA_HP, POLA_NAMA, POLA_NOPOL, saringHp, saringNama, saringNopol } from "@/lib/isian";

describe("bentuk isian", () => {
  it.each([
    [POLA_HP, ["081234567890", "6281234567890", "+6281234567890"], ["0812abc4567", "812345678", "0812", ""]],
    [POLA_NAMA, ["Siti Nur'aini", "R. A. Dewi"], ["Siti 2", "081234"]],
    [POLA_NOPOL, ["-", "B 1234 XYZ", "D1AB", "AB 12"], ["motor", "1234", "B XYZ"]],
    [
      POLA_EMAIL,
      ["siti@gmail.com", "siti.aminah+kos@kampus.ac.id", "a_b-c@my-mail.co"],
      ["siti@gmail", "sitigmail.com", "siti@@gmail.com", "siti @gmail.com", "siti..a@gmail.com", "siti.@gmail.com", "siti@gmail.c"],
    ],
  ])("pola %s", (pola, sah, salah) => {
    for (const v of sah) expect(cocok(pola, v), v).toBe(true);
    for (const v of salah) expect(cocok(pola, v), v).toBe(false);
  });

  it("menyaring karakter yang tidak mungkin benar", () => {
    expect(saringHp("0812-3456 (7890) wa")).toBe("081234567890");
    expect(saringNama("Siti2 Aminah3")).toBe("Siti Aminah");
    expect(saringNopol("b 1234 xyz!")).toBe("B 1234 XYZ");
  });
});
