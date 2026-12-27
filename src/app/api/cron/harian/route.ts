import { NextResponse } from "next/server";
import { cocokSecret } from "@/lib/cron-auth";
import { cobaPakai } from "@/lib/rate-limit";
import { kirimTelegram } from "@/lib/telegram";
import { jalankanPengingatJatuhTempo, sinkronPelanggaran, sinkronStatusPengaduan } from "@/lib/jobs";

export const dynamic = "force-dynamic";

// Error DB/jaringan sesaat (Turso dari Workers) biasanya hilang di percobaan kedua.
// Job idempoten, jadi aman diulang. Gagal dua kali baru dianggap gagal.
async function cobaUlang<T>(nama: string, job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (e) {
    console.error(`Cron ${nama} gagal, mencoba ulang:`, e);
    await new Promise((r) => setTimeout(r, 1000));
    try {
      return await job();
    } catch (e2) {
      console.error(`Cron ${nama} gagal lagi:`, e2);
      throw e2;
    }
  }
}

function alasanSingkat(e: unknown) {
  const cause = e instanceof Error && e.cause instanceof Error ? ` <- ${e.cause.message}` : "";
  return `${e instanceof Error ? e.message : String(e)}${cause}`.slice(0, 250);
}

/**
 * Menjalankan semua job terjadwal. Nama path "harian" peninggalan Vercel; kini
 * dipanggil tiap 15 menit oleh cron-worker, jadi semua job harus idempoten.
 * Endpoint ini publik secara jaringan, jadi diamankan dengan CRON_SECRET dan
 * tidak boleh mengandalkan sesi.
 */
export async function GET(request: Request) {
  const rahasia = process.env.CRON_SECRET;
  if (!rahasia || !cocokSecret(request.headers.get("authorization"), `Bearer ${rahasia}`)) {
    return NextResponse.json({ error: "Tidak diizinkan" }, { status: 401 });
  }

  // Satu job gagal tidak boleh membatalkan job lain.
  const jobs = [
    { kunci: "pengingat_jatuh_tempo", nama: "pengingat jatuh tempo", job: jalankanPengingatJatuhTempo },
    { kunci: "sinkron_pengaduan", nama: "sinkron pengaduan", job: sinkronStatusPengaduan },
    // Tanpa migrasi 015, gagal hanya setelah poin_berlaku_sejak diisi.
    { kunci: "sinkron_pelanggaran", nama: "sinkron pelanggaran", job: () => sinkronPelanggaran() },
  ];
  const selesai = await Promise.allSettled(jobs.map(({ nama, job }) => cobaUlang<object>(nama, job)));

  const hasil = Object.fromEntries(
    selesai.map((r, i) => [jobs[i].kunci, r.status === "fulfilled" ? r.value : { error: "gagal" }]),
  );

  const adaGagal = selesai.some((r) => r.status === "rejected");
  if (adaGagal) {
    // Maksimal satu peringatan per jam supaya cron 15 menit tidak membanjiri chat.
    const gagal = jobs
      .filter((_, i) => selesai[i].status === "rejected")
      .map((j) => j.nama)
      .join(", ");
    const alasan = selesai
      .map((r) => (r.status === "rejected" ? alasanSingkat(r.reason) : null))
      .filter(Boolean)
      .join(" | ")
      .replaceAll("<", "&lt;");
    if ((await cobaPakai("alert-cron", 1, 3600)).ok) {
      await kirimTelegram(`<b>Cron Teman Rara gagal</b>
Job: ${gagal}.
Penyebab: ${alasan}`);
    }
  }
  return NextResponse.json(hasil, { status: adaGagal ? 500 : 200 });
}
