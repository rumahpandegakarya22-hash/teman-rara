import { describe, expect, it } from "vitest";
import { MAKS_GAGAL, TEKS_GERBANG, layarSetelahGagal, tentukanLayar, type KeadaanPerangkat } from "@/lib/gerbang-push";
import { urlBase64ToUint8Array } from "@/lib/push-klien";

const dasar: KeadaanPerangkat = { didukung: true, izin: "default", ios: false, mandiri: false, adaLangganan: false };
const keadaan = (ubah: Partial<KeadaanPerangkat>): KeadaanPerangkat => ({ ...dasar, ...ubah });

describe("tentukanLayar", () => {
  it("iOS yang belum dibuka dari ikon Layar Utama diminta menambahkan ke Layar Utama", () => {
    expect(tentukanLayar(keadaan({ ios: true, mandiri: false, didukung: false }))).toBe("pasang_layar_utama");
  });

  it("iPhone di Safari tetap diminta memasang walau izin sudah granted", () => {
    expect(tentukanLayar(keadaan({ ios: true, mandiri: false, izin: "granted", adaLangganan: true }))).toBe("pasang_layar_utama");
  });

  it("perangkat tanpa dukungan push mendapat layar tidak didukung", () => {
    expect(tentukanLayar(keadaan({ didukung: false }))).toBe("tidak_didukung");
  });

  it("izin ditolak mendapat layar ditolak", () => {
    expect(tentukanLayar(keadaan({ izin: "denied" }))).toBe("ditolak");
  });

  it("izin granted dan sudah berlangganan lolos", () => {
    expect(tentukanLayar(keadaan({ izin: "granted", adaLangganan: true }))).toBe("lolos");
  });

  it("izin granted tanpa langganan didaftarkan ulang diam-diam", () => {
    expect(tentukanLayar(keadaan({ izin: "granted", adaLangganan: false }))).toBe("daftar_ulang");
  });

  it("Android Chrome yang belum diminta izin diminta mengaktifkan", () => {
    expect(tentukanLayar(keadaan({ izin: "default" }))).toBe("aktifkan");
  });

  it("iPhone yang dibuka dari ikon dan belum diminta izin diminta mengaktifkan", () => {
    expect(tentukanLayar(keadaan({ ios: true, mandiri: true, izin: "default" }))).toBe("aktifkan");
  });

  it("iPhone dari ikon dengan izin granted tanpa langganan didaftarkan ulang", () => {
    expect(tentukanLayar(keadaan({ ios: true, mandiri: true, izin: "granted", adaLangganan: false }))).toBe("daftar_ulang");
  });
});

describe("TEKS_GERBANG", () => {
  it("memuat teks persis sesuai desain", () => {
    expect(TEKS_GERBANG.ios).toBe("Untuk perangkat iOS, tambahkan Teman Rara ke Layar Utama/Home Screen");
    expect(TEKS_GERBANG.android).toBe("Gunakan Chrome dan jangan buka dari dalam WhatsApp atau Instagram.");
    expect(TEKS_GERBANG.ditolak).toBe("Izin notifikasi ditolak. Ubah di pengaturan peramban atau perangkat, lalu muat ulang.");
    expect(TEKS_GERBANG.tidakDidukung).toBe("Perangkat atau peramban ini belum mendukung notifikasi. Buka dengan Chrome atau Safari.");
    expect(TEKS_GERBANG.tombol).toBe("Aktifkan notifikasi");
    expect(TEKS_GERBANG.aktif).toBe("Notifikasi aktif di perangkat ini");
  });
});

describe("urlBase64ToUint8Array", () => {
  it("mendekode base64 biasa", () => {
    expect([...urlBase64ToUint8Array("AQID")]).toEqual([1, 2, 3]);
  });
  it("mendekode varian URL (karakter - dan _, tanpa padding)", () => {
    expect([...urlBase64ToUint8Array("-_8")]).toEqual([251, 255]);
  });
});

describe("layarSetelahGagal", () => {
  it("setelah gagal kedua kalinya penghuni tidak dibiarkan mengulang tanpa akhir", () => {
    expect(MAKS_GAGAL).toBe(2);
    expect(layarSetelahGagal(1)).toBe("aktifkan");
    expect(layarSetelahGagal(2)).toBe("tidak_didukung");
    expect(layarSetelahGagal(5)).toBe("tidak_didukung");
  });
});
