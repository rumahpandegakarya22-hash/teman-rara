"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { trFeedbackAnonim, trFeedbackPartisipasi } from "@/db/schema";
import { pesanAman } from "@/lib/anonim";
import { sudahIsiFeedbackBulanIni } from "@/lib/feedback-rutin";
import { cobaPakai } from "@/lib/rate-limit";
import { getPenghuniAktif } from "@/lib/tenant";
import { hariIniWIB } from "@/lib/waktu";

const schema = z.object({
  rating: z.coerce.number().int().min(1, "Pilih nilai 1 sampai 5").max(5, "Pilih nilai 1 sampai 5"),
  komentar: z.string().trim().max(500).optional().or(z.literal("")),
});

export type FeedbackState = { error?: string; sukses?: boolean };

/** Partisipasi dan jawaban satu transaksi, sengaja tanpa penghubung antar barisnya. */
export async function kirimFeedbackRutin(_prev: FeedbackState, formData: FormData): Promise<FeedbackState> {
  const penghuni = await getPenghuniAktif();
  if (!penghuni) return { error: "Kamu belum terhubung ke kamar mana pun." };
  if (!(await cobaPakai(`feedback:${penghuni.id_penghuni}`, 10, 3600)).ok) {
    return { error: "Terlalu banyak percobaan. Coba lagi nanti." };
  }

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Isian belum benar." };

  const sudah = { error: "Kamu sudah mengisi feedback bulan ini." };
  const periode = hariIniWIB().slice(0, 7);
  try {
    // Termasuk tabel lama, yang tidak terlindung PK tabel partisipasi.
    if (await sudahIsiFeedbackBulanIni(penghuni.id_penghuni)) return sudah;

    const tersimpan = await db.transaction(async (tx) => {
      const baru = await tx
        .insert(trFeedbackPartisipasi)
        .values({ id_penghuni: penghuni.id_penghuni, periode })
        .onConflictDoNothing()
        .returning({ periode: trFeedbackPartisipasi.periode });
      if (baru.length === 0) return false;
      await tx
        .insert(trFeedbackAnonim)
        .values({ periode, rating: parsed.data.rating, komentar: parsed.data.komentar || null });
      return true;
    });
    if (!tersimpan) return sudah;
  } catch (e) {
    console.error("[feedback] gagal:", pesanAman(e));
    return { error: "Gagal menyimpan feedback. Coba lagi sebentar." };
  }

  revalidatePath("/kamar");
  return { sukses: true };
}
