import "server-only";
import { buildPushPayload } from "@block65/webcrypto-web-push";
import { and, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { escapeHtml, kirimTelegram } from "@/lib/telegram";
import { trPushSubscription } from "@/db/schema";

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@example.com";

const siap = Boolean(publicKey && privateKey);

export type IsiNotifikasi = { title: string; body: string; url?: string };
export type TujuanPush = { endpoint: string; p256dh: string; auth: string };
export type PesanPush = { langganan: TujuanPush; isi: IsiNotifikasi };
export type HasilLot = { terkirim: number; mati: string[] };
type HasilKirim = { terkirim: number; kedaluwarsa: number; gagal: number };

/**
 * Workers Free membatasi CPU 10 ms per proses; satu pengiriman memakai ±1 ms.
 * Jadi pengiriman dipecah per kelompok kecil yang masing-masing diproses di
 * panggilan sendiri (rute /api/push/lot lewat binding Worker ini).
 */
export const PUSH_PER_LOT_BAWAAN = 3;

export function ukuranLot() {
  const n = Number(process.env.PUSH_PER_LOT);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : PUSH_PER_LOT_BAWAAN;
}

const kolomLangganan = {
  endpoint: trPushSubscription.endpoint,
  p256dh: trPushSubscription.p256dh,
  auth: trPushSubscription.auth,
};

/**
 * Semua notifikasi (pengumuman, pengingat, status pengaduan) dikirim ke semua
 * perangkat yang terdaftar: penghuni tidak bisa mematikannya, jadi tidak ada
 * penyaringan preferensi di sini.
 */

/** Kirim ke satu penghuni. */
export async function kirimKePenghuni(idPenghuni: string, isi: IsiNotifikasi) {
  const { terkirim } = await kirimKePenghuniBanyak([{ id_penghuni: idPenghuni, isi }]);
  return { terkirim };
}

/** Satu kueri langganan untuk banyak penghuni, lalu dikirim terbagi. Isi boleh berbeda per penghuni. */
export async function kirimKePenghuniBanyak(pesan: { id_penghuni: string; isi: IsiNotifikasi }[]) {
  if (!siap || pesan.length === 0) return { terkirim: 0 };

  const ids = [...new Set(pesan.map((p) => p.id_penghuni))];
  const baris = await db
    .select({ ...kolomLangganan, id_penghuni: trPushSubscription.id_penghuni })
    .from(trPushSubscription)
    .where(and(inArray(trPushSubscription.id_penghuni, ids), isNull(trPushSubscription.deleted_at)));

  const daftar: PesanPush[] = pesan.flatMap((p) =>
    baris.filter((b) => b.id_penghuni === p.id_penghuni).map((b) => ({ langganan: b, isi: p.isi })),
  );
  const { terkirim } = await kirimTerbagi(daftar);
  return { terkirim };
}

/** Kirim ke semua langganan aktif milik penghuni. Dipakai untuk pengumuman papan informasi. */
export async function kirimKeSemua(isi: IsiNotifikasi) {
  if (!siap) return { terkirim: 0, kedaluwarsa: 0, gagal: 0 };

  const langganan = await db
    .select(kolomLangganan)
    .from(trPushSubscription)
    .where(and(isNotNull(trPushSubscription.id_penghuni), isNull(trPushSubscription.deleted_at)));

  return kirimTerbagi(langganan.map((l) => ({ langganan: l, isi })));
}

/**
 * Notifikasi ke pengelola lewat Telegram (pengelola bekerja di Mini App Ops yang
 * instance Clerk-nya beda, jadi tidak ada kanal push untuk mereka di sini).
 * `url` diabaikan: pengelola membuka Ops, bukan halaman penghuni.
 */
export async function kirimKePengelola(isi: IsiNotifikasi) {
  return kirimTelegram(`<b>${escapeHtml(isi.title)}</b>
${escapeHtml(isi.body)}`);
}

/** Satu kelompok kecil: siapkan, enkripsi, dan kirim ke layanan push. Tidak menyentuh database. */
export async function kirimLot(daftar: PesanPush[]): Promise<HasilLot> {
  if (!siap) return { terkirim: 0, mati: [] };

  const vapid = { subject, publicKey: publicKey!, privateKey: privateKey! };
  const mati: string[] = [];

  const hasil = await Promise.allSettled(
    daftar.map(async ({ langganan: s, isi }) => {
      try {
        const req = await buildPushPayload(
          { data: JSON.stringify(isi), options: { ttl: 86400 } },
          { endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } },
          vapid,
        );
        const res = await fetch(s.endpoint, req);
        if (res.ok) return;
        if (res.status === 404 || res.status === 410) mati.push(s.endpoint);
        throw new Error(`HTTP ${res.status} ${await res.text().catch(() => "")}`);
      } catch (e) {
        console.error("[push] gagal", new URL(s.endpoint).host, e instanceof Error ? e.message : e);
        throw e;
      }
    }),
  );

  return { terkirim: hasil.filter((r) => r.status === "fulfilled").length, mati };
}

type Pengikat = { fetch: (url: string, init: RequestInit) => Promise<Response> };

/** Binding ke Worker ini sendiri; null di tes dan dev lokal. Di-cast karena cloudflare-env.d.ts tidak ikut git. */
async function bindingDiri(): Promise<Pengikat | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = getCloudflareContext().env as unknown as { WORKER_SELF_REFERENCE?: Pengikat };
    return env.WORKER_SELF_REFERENCE ?? null;
  } catch {
    return null;
  }
}

/** Kirim satu kelompok lewat rute lot; diulang sekali bila gagal. null = gagal dua kali. */
async function kirimLewatBinding(diri: Pengikat, lot: PesanPush[]): Promise<HasilLot | null> {
  for (let percobaan = 0; percobaan < 2; percobaan++) {
    try {
      const res = await diri.fetch("https://self/api/push/lot", {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.CRON_SECRET}`, "content-type": "application/json" },
        body: JSON.stringify({ daftar: lot }),
      });
      if (res.ok) return (await res.json()) as HasilLot;
    } catch {
      /* dicoba sekali lagi */
    }
  }
  console.error("[push] kelompok gagal dua kali", lot.length);
  return null;
}

/**
 * Sampai `ukuranLot()` perangkat dikirim langsung. Lebih dari itu dipecah dan
 * semua kelompok dikirim paralel lewat binding (jatah CPU masing-masing). Tanpa
 * binding (tes, dev lokal) kelompok dikirim berurutan di proses yang sama.
 */
export async function kirimTerbagi(daftar: PesanPush[]): Promise<HasilKirim> {
  if (daftar.length === 0) return { terkirim: 0, kedaluwarsa: 0, gagal: 0 };

  const k = ukuranLot();
  const lot: PesanPush[][] = [];
  for (let i = 0; i < daftar.length; i += k) lot.push(daftar.slice(i, i + k));

  const diri = lot.length > 1 && process.env.CRON_SECRET ? await bindingDiri() : null;
  let hasil: (HasilLot | null)[];
  if (diri) {
    hasil = await Promise.all(lot.map((l) => kirimLewatBinding(diri, l)));
  } else {
    hasil = [];
    for (const l of lot) hasil.push(await kirimLot(l));
  }

  let terkirim = 0;
  let gagal = 0;
  const mati: string[] = [];
  hasil.forEach((h, i) => {
    if (!h) gagal += lot[i].length;
    else {
      terkirim += h.terkirim;
      mati.push(...h.mati);
    }
  });

  if (mati.length > 0) {
    await db
      .update(trPushSubscription)
      .set({ deleted_at: new Date().toISOString() })
      .where(inArray(trPushSubscription.endpoint, mati));
  }

  return { terkirim, kedaluwarsa: mati.length, gagal };
}
