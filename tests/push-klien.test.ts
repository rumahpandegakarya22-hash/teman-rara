import { describe, expect, it, vi } from "vitest";
import { pantauKembaliKeAplikasi, sinkronkanLangganan } from "@/lib/push-klien";

const gudang = () => {
  const isi = new Map<string, string>();
  return { getItem: (k: string) => isi.get(k) ?? null, setItem: (k: string, v: string) => void isi.set(k, v) };
};
const langganan = { toJSON: () => ({ endpoint: "https://push.example/x", keys: { p256dh: "p", auth: "a" } }) };

describe("sinkronkanLangganan", () => {
  it("mengirim langganan peramban ke server sekali per sesi penghuni", async () => {
    const kirim = vi.fn<(url: string, init: { body: string }) => Promise<{ ok: boolean }>>(async () => ({ ok: true }));
    const storage = gudang();
    const dep = { storage, ambilLangganan: async () => langganan, kirim };

    expect(await sinkronkanLangganan("A", dep)).toBe("dikirim");
    expect(kirim).toHaveBeenCalledTimes(1);
    expect(kirim.mock.calls[0][0]).toBe("/api/push/subscribe");
    expect(JSON.parse(kirim.mock.calls[0][1].body)).toMatchObject({ endpoint: "https://push.example/x" });

    expect(await sinkronkanLangganan("A", dep)).toBe("dilewati");
    expect(kirim).toHaveBeenCalledTimes(1);
    // penghuni lain di tab yang sama harus ikut mengambil alih tautan perangkat
    expect(await sinkronkanLangganan("B", dep)).toBe("dikirim");
    expect(kirim).toHaveBeenCalledTimes(2);
  });

  it("tidak menandai selesai bila server menolak, jadi dicoba lagi di kunjungan berikutnya", async () => {
    const kirim = vi.fn(async () => ({ ok: false }));
    const dep = { storage: gudang(), ambilLangganan: async () => langganan, kirim };
    expect(await sinkronkanLangganan("A", dep)).toBe("gagal");
    expect(await sinkronkanLangganan("A", dep)).toBe("gagal");
    expect(kirim).toHaveBeenCalledTimes(2);
  });

  it("tanpa langganan di peramban tidak mengirim apa pun", async () => {
    const kirim = vi.fn(async () => ({ ok: true }));
    expect(await sinkronkanLangganan("A", { storage: gudang(), ambilLangganan: async () => null, kirim })).toBe("tidak_ada");
    expect(kirim).not.toHaveBeenCalled();
  });
});

describe("pantauKembaliKeAplikasi", () => {
  function dokumenPalsu() {
    const pendengar = new Set<() => void>();
    return {
      visibilityState: "hidden" as DocumentVisibilityState,
      addEventListener: (_jenis: "visibilitychange", f: () => void) => void pendengar.add(f),
      removeEventListener: (_jenis: "visibilitychange", f: () => void) => void pendengar.delete(f),
      picu: () => pendengar.forEach((f) => f()),
      jumlah: () => pendengar.size,
    };
  }

  it("memeriksa ulang hanya saat halaman kembali terlihat dan berhenti setelah dibatalkan", () => {
    const doc = dokumenPalsu();
    const periksa = vi.fn();
    const batal = pantauKembaliKeAplikasi(doc, periksa);

    doc.picu();
    expect(periksa).not.toHaveBeenCalled();

    doc.visibilityState = "visible";
    doc.picu();
    expect(periksa).toHaveBeenCalledTimes(1);

    batal();
    expect(doc.jumlah()).toBe(0);
    doc.picu();
    expect(periksa).toHaveBeenCalledTimes(1);
  });
});
