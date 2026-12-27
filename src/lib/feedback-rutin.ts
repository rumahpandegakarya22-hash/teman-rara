import { and, eq } from "drizzle-orm";
import { unionAll } from "drizzle-orm/sqlite-core";
import { db } from "@/db";
import { trFeedbackPartisipasi, trFeedbackRutin } from "@/db/schema";
import { hariIniWIB } from "@/lib/waktu";

export async function sudahIsiFeedbackBulanIni(idPenghuni: string): Promise<boolean> {
  const periode = hariIniWIB().slice(0, 7);
  // tr_feedback_rutin sudah tidak ditulisi, tapi isiannya masih dihitung.
  const cari = (t: typeof trFeedbackPartisipasi | typeof trFeedbackRutin) =>
    db
      .select({ periode: t.periode })
      .from(t)
      .where(and(eq(t.id_penghuni, idPenghuni), eq(t.periode, periode)));
  // Satu kueri gabungan: tiap kueri ke Turso adalah satu permintaan jaringan dan memakan CPU.
  const hasil = await unionAll(cari(trFeedbackPartisipasi), cari(trFeedbackRutin)).limit(1);
  return hasil.length > 0;
}
