import "server-only";
import { lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { trRateLimit } from "@/db/schema";

/**
 * Hitung satu percobaan untuk `kunci` pada jendela waktu tetap. Satu statement
 * upsert atomik, jadi aman dipanggil paralel dari banyak isolate Workers.
 */
export async function cobaPakai(
  kunci: string,
  maks: number,
  jendelaDetik: number,
  sekarangMs: number = Date.now(),
  saatGagal: "buka" | "tutup" = "buka",
): Promise<{ ok: boolean; sisa: number }> {
  // Waktu mulai jendela (detik epoch), supaya bisa dibandingkan saat pembersihan.
  const jendela = Math.floor(sekarangMs / 1000 / jendelaDetik) * jendelaDetik;
  try {
    const [baris] = await db
      .insert(trRateLimit)
      .values({ kunci, jendela, jumlah: 1 })
      .onConflictDoUpdate({
        target: [trRateLimit.kunci, trRateLimit.jendela],
        set: { jumlah: sql`${trRateLimit.jumlah} + 1` },
      })
      .returning({ jumlah: trRateLimit.jumlah });
    return { ok: baris.jumlah <= maks, sisa: Math.max(maks - baris.jumlah, 0) };
  } catch (e) {
    // Bawaan fail-open: DB bermasalah tidak boleh mematikan layanan utama.
    // "tutup" untuk jalur yang batasnya adalah pengaman (klaim akun, pendaftaran).
    console.error(`[rate-limit] gagal (${saatGagal}):`, e);
    return saatGagal === "buka" ? { ok: true, sisa: maks } : { ok: false, sisa: 0 };
  }
}

/** Hapus baris yang jendelanya mulai lebih dari `umurDetik` yang lalu. */
export async function bersihkanRateLimit(sekarangMs: number = Date.now(), umurDetik = 86_400): Promise<number> {
  const batas = Math.floor(sekarangMs / 1000) - umurDetik;
  const hasil = await db.delete(trRateLimit).where(lt(trRateLimit.jendela, batas)).returning({ k: trRateLimit.kunci });
  return hasil.length;
}
