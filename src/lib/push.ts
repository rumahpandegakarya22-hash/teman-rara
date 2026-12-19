import "server-only";
import { buildPushPayload } from "@block65/webcrypto-web-push";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { escapeHtml, kirimTelegram } from "@/lib/telegram";
import { trNotificationPreference, trPushSubscription } from "@/db/schema";

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@example.com";

const siap = Boolean(publicKey && privateKey);

export type IsiNotifikasi = { title: string; body: string; url?: string };

const kolomLangganan = {
  endpoint: trPushSubscription.endpoint,
  p256dh: trPushSubscription.p256dh,
  auth: trPushSubscription.auth,
};

/** Kirim ke satu penghuni. Melewati yang mematikan notifikasi push. */
export async function kirimKePenghuni(idPenghuni: string, isi: IsiNotifikasi) {
  if (!siap) return { terkirim: 0, dilewati: "VAPID belum dikonfigurasi" };

  const [preferensi] = await db
    .select({ push_enabled: trNotificationPreference.push_enabled })
    .from(trNotificationPreference)
    .where(eq(trNotificationPreference.id_penghuni, idPenghuni))
    .limit(1);
  // Belum pernah mengatur berarti dianggap setuju (default kolom 1).
  if (preferensi && !preferensi.push_enabled) return { terkirim: 0, dilewati: "push dimatikan" };

  const langganan = await db
    .select(kolomLangganan)
    .from(trPushSubscription)
    .where(and(eq(trPushSubscription.id_penghuni, idPenghuni), isNull(trPushSubscription.deleted_at)));

  return kirimKeBanyak(langganan, isi);
}

/** Kirim ke semua langganan aktif. Dipakai untuk pengumuman papan informasi. */
export async function kirimKeSemua(isi: IsiNotifikasi) {
  if (!siap) return { terkirim: 0, dilewati: "VAPID belum dikonfigurasi" };

  const langganan = await db
    .select(kolomLangganan)
    .from(trPushSubscription)
    .where(isNull(trPushSubscription.deleted_at));

  return kirimKeBanyak(langganan, isi);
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

async function kirimKeBanyak(
  langganan: { endpoint: string; p256dh: string; auth: string }[],
  isi: IsiNotifikasi,
) {
  const vapid = { subject, publicKey: publicKey!, privateKey: privateKey! };
  const mati: string[] = [];

  const hasil = await Promise.allSettled(
    langganan.map(async (s) => {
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

  if (mati.length > 0) {
    await db
      .update(trPushSubscription)
      .set({ deleted_at: new Date().toISOString() })
      .where(inArray(trPushSubscription.endpoint, mati));
  }

  return { terkirim: hasil.filter((r) => r.status === "fulfilled").length, kedaluwarsa: mati.length };
}
