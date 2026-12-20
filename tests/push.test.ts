import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buatDbUji } from "./helpers/db-uji";
import { occupancyHistory, trNotificationPreference, trPushSubscription } from "@/db/schema";
import type { PesanPush } from "@/lib/push";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  return { db: uji.db };
});

const bangun = vi.hoisted(() =>
  vi.fn<(isi: { data: string }) => Promise<object>>(async () => ({ method: "POST", headers: {}, body: "x" })),
);
vi.mock("@block65/webcrypto-web-push", () => ({ buildPushPayload: bangun }));

const binding = vi.hoisted(() => ({ ada: true, fetch: vi.fn() }));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => {
    if (!binding.ada) throw new Error("di luar konteks Cloudflare");
    return { env: { WORKER_SELF_REFERENCE: { fetch: binding.fetch } } };
  },
}));

const pushFetch = vi.fn();
const statusPush = new Map<string, number>();

let push: typeof import("@/lib/push");

const isi = { title: "Pengumuman baru", body: "Isi", url: "/" };
const pesan = (n: number): PesanPush[] =>
  Array.from({ length: n }, (_, i) => ({
    langganan: { endpoint: `https://push.example/${i}`, p256dh: "p", auth: "a" },
    isi,
  }));

/** Meniru rute /api/push/lot: menjalankan kirimLot pada isi permintaan. */
async function lotNormal(_url: string, init: { body: string }) {
  const { daftar } = JSON.parse(init.body);
  return new Response(JSON.stringify(await push.kirimLot(daftar)), { status: 200 });
}

let nomor = 0;
async function penghuni(id: string) {
  await uji.db.insert(occupancyHistory).values({ id_penghuni: id, nama: id, no_kamar: "1", tanggal_mulai: "2026-01-01" });
}
async function langganan(id: string | null, endpoint: string, deleted_at?: string) {
  await uji.db.insert(trPushSubscription).values({ endpoint, p256dh: "p", auth: "a", id_penghuni: id, deleted_at: deleted_at ?? null });
}

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("CRON_SECRET", "rahasia");
  vi.stubGlobal("fetch", pushFetch);
  push = await import("@/lib/push");
});

beforeEach(async () => {
  nomor++;
  vi.stubEnv("PUSH_PER_LOT", "");
  binding.ada = true;
  binding.fetch.mockReset().mockImplementation(lotNormal);
  statusPush.clear();
  pushFetch.mockReset().mockImplementation(async (url: string) => new Response(null, { status: statusPush.get(String(url)) ?? 201 }));
  bangun.mockClear();
  await uji.db.delete(trPushSubscription);
  await uji.db.delete(trNotificationPreference);
});

describe("ukuranLot", () => {
  it("memakai PUSH_PER_LOT bila 1-10, selain itu bawaan 3", () => {
    expect(push.PUSH_PER_LOT_BAWAAN).toBe(3);
    expect(push.ukuranLot()).toBe(3);
    for (const [nilai, hasil] of [["5", 5], ["1", 1], ["10", 10], ["0", 3], ["abc", 3], ["11", 3]] as const) {
      vi.stubEnv("PUSH_PER_LOT", nilai);
      expect(push.ukuranLot()).toBe(hasil);
    }
  });
});

describe("kirimTerbagi", () => {
  it("tiga perangkat dikirim langsung tanpa memanggil binding", async () => {
    const hasil = await push.kirimTerbagi(pesan(3));
    expect(binding.fetch).not.toHaveBeenCalled();
    expect(pushFetch).toHaveBeenCalledTimes(3);
    expect(hasil).toMatchObject({ terkirim: 3, kedaluwarsa: 0, gagal: 0 });
  });

  it("tujuh perangkat dipecah 3+3+1 dan dikirim lewat binding dengan rahasia", async () => {
    const hasil = await push.kirimTerbagi(pesan(7));
    expect(binding.fetch).toHaveBeenCalledTimes(3);
    const ukuran = binding.fetch.mock.calls.map(([, init]) => JSON.parse(init.body).daftar.length).sort();
    expect(ukuran).toEqual([1, 3, 3]);
    const [url, init] = binding.fetch.mock.calls[0];
    expect(url).toBe("https://self/api/push/lot");
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe("Bearer rahasia");
    expect(hasil).toMatchObject({ terkirim: 7, gagal: 0 });
  });

  it("kelompok yang gagal sekali lalu berhasil diulang tanpa menghitung gagal", async () => {
    let sudahGagal = false;
    binding.fetch.mockImplementation(async (url: string, init: { body: string }) => {
      const memuatNol = JSON.parse(init.body).daftar.some((d: PesanPush) => d.langganan.endpoint.endsWith("/0"));
      if (memuatNol && !sudahGagal) {
        sudahGagal = true;
        return new Response("galat", { status: 500 });
      }
      return lotNormal(url, init);
    });
    const hasil = await push.kirimTerbagi(pesan(7));
    expect(binding.fetch).toHaveBeenCalledTimes(4);
    expect(hasil).toMatchObject({ terkirim: 7, gagal: 0 });
  });

  it("kelompok yang gagal dua kali dihitung gagal dan tidak menghentikan kelompok lain", async () => {
    binding.fetch.mockImplementation(async (url: string, init: { body: string }) => {
      const memuatNol = JSON.parse(init.body).daftar.some((d: PesanPush) => d.langganan.endpoint.endsWith("/0"));
      if (memuatNol) throw new Error("binding putus");
      return lotNormal(url, init);
    });
    const hasil = await push.kirimTerbagi(pesan(7));
    expect(hasil).toMatchObject({ terkirim: 4, gagal: 3 });
  });

  it("tanpa binding semua kelompok dikirim berurutan di proses yang sama", async () => {
    binding.ada = false;
    const hasil = await push.kirimTerbagi(pesan(7));
    expect(binding.fetch).not.toHaveBeenCalled();
    expect(pushFetch).toHaveBeenCalledTimes(7);
    expect(hasil).toMatchObject({ terkirim: 7, gagal: 0 });
  });

  it("perangkat yang dijawab 410 ditandai dihapus lewat satu UPDATE", async () => {
    await penghuni(`P${nomor}`);
    const daftar = pesan(3);
    for (const d of daftar) await langganan(`P${nomor}`, d.langganan.endpoint);
    statusPush.set("https://push.example/2", 410);
    const hasil = await push.kirimTerbagi(daftar);
    expect(hasil).toMatchObject({ terkirim: 2, kedaluwarsa: 1 });
    const baris = await uji.db.select().from(trPushSubscription).where(eq(trPushSubscription.endpoint, "https://push.example/2"));
    expect(baris[0].deleted_at).not.toBeNull();
  });

  it("PUSH_PER_LOT mengubah ukuran kelompok", async () => {
    vi.stubEnv("PUSH_PER_LOT", "5");
    await push.kirimTerbagi(pesan(7));
    const ukuran = binding.fetch.mock.calls.map(([, init]) => JSON.parse(init.body).daftar.length).sort();
    expect(ukuran).toEqual([2, 5]);
  });
});

describe("pengirim ke penghuni", () => {
  it("kirimKeSemua mengirim ke semua langganan aktif dan melewati yang sudah dihapus", async () => {
    await penghuni(`A${nomor}`);
    await langganan(`A${nomor}`, "https://push.example/a1");
    await langganan(null, "https://push.example/a2");
    await langganan(`A${nomor}`, "https://push.example/a3", "2026-12-01T00:00:00Z");
    const hasil = await push.kirimKeSemua(isi);
    const tujuan = pushFetch.mock.calls.map(([url]) => url).sort();
    expect(tujuan).toEqual(["https://push.example/a1", "https://push.example/a2"]);
    expect(hasil.terkirim).toBe(2);
  });

  it("kirimKePenghuni tetap mengirim walau preferensi push dimatikan", async () => {
    await penghuni(`B${nomor}`);
    await uji.db.insert(trNotificationPreference).values({ id_penghuni: `B${nomor}`, push_enabled: false });
    await langganan(`B${nomor}`, "https://push.example/b1");
    const hasil = await push.kirimKePenghuni(`B${nomor}`, isi);
    expect(hasil.terkirim).toBe(1);
  });

  it("kirimKePenghuniBanyak memakai isi masing-masing penghuni untuk semua perangkatnya", async () => {
    await penghuni(`C${nomor}`);
    await penghuni(`D${nomor}`);
    await langganan(`C${nomor}`, "https://push.example/c1");
    await langganan(`C${nomor}`, "https://push.example/c2");
    await langganan(`D${nomor}`, "https://push.example/d1");
    const hasil = await push.kirimKePenghuniBanyak([
      { id_penghuni: `C${nomor}`, isi: { title: "untuk C", body: "x" } },
      { id_penghuni: `D${nomor}`, isi: { title: "untuk D", body: "y" } },
    ]);
    const judul = bangun.mock.calls.map(([isi]) => JSON.parse(isi.data).title).sort();
    expect(judul).toEqual(["untuk C", "untuk C", "untuk D"]);
    expect(hasil.terkirim).toBe(3);
  });

  it("penghuni tanpa perangkat tidak menimbulkan pengiriman", async () => {
    const hasil = await push.kirimKePenghuniBanyak([{ id_penghuni: "tidak-ada", isi }]);
    expect(pushFetch).not.toHaveBeenCalled();
    expect(hasil.terkirim).toBe(0);
  });
});
