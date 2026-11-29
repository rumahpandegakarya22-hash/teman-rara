import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { trFeedbackPartisipasi, trFeedbackRutin } from "@/db/schema";
import { hariIniWIB } from "@/lib/waktu";

export async function sudahIsiFeedbackBulanIni(idPenghuni: string): Promise<boolean> {
  const periode = hariIniWIB().slice(0, 7);
  // tr_feedback_rutin sudah tidak ditulisi, tapi isiannya masih dihitung.
  const hasil = await Promise.all(
    [trFeedbackPartisipasi, trFeedbackRutin].map((t) =>
      db
        .select({ periode: t.periode })
        .from(t)
        .where(and(eq(t.id_penghuni, idPenghuni), eq(t.periode, periode)))
        .limit(1),
    ),
  );
  return hasil.some((baris) => baris.length > 0);
}
