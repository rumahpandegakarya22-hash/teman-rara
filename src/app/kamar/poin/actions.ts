"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLog, pelanggaranPeraturan as p } from "@/db/schema";
import { bacaParameter, tambahJam, tampil, waktuWIB } from "@/lib/poin/penghuni";
import { kirimKePengelola } from "@/lib/push";
import { cobaPakai } from "@/lib/rate-limit";
import { getPenghuniAktif } from "@/lib/tenant";

const schema = z.object({
  id: z.coerce.number().int().positive(),
  // Textarea mengirim baris baru sebagai CRLF; dihitung satu karakter seperti di browser.
  alasan: z
    .string()
    .transform((s) => s.replace(/\r\n/g, "\n").trim())
    .pipe(z.string().min(10, "Alasan minimal 10 karakter.").max(500, "Alasan maksimal 500 karakter.")),
});

const TIDAK_BISA = "Catatan ini sudah tidak bisa dibanding. Muat ulang halaman.";

export type BandingState = { error?: string; sukses?: boolean };

export async function ajukanBanding(_prev: BandingState, formData: FormData): Promise<BandingState> {
  const penghuni = await getPenghuniAktif();
  if (!penghuni) return { error: "Kamu belum terhubung ke kamar mana pun." };

  const parsed = schema.safeParse({ id: formData.get("id"), alasan: formData.get("alasan") });
  if (!parsed.success) {
    const galat = parsed.error.issues[0];
    return { error: galat?.path[0] === "alasan" ? galat.message : TIDAK_BISA };
  }
  const { id, alasan } = parsed.data;

  const { ok } = await cobaPakai(`banding:${penghuni.id_penghuni}`, 5, 3600);
  if (!ok) return { error: "Terlalu banyak percobaan. Coba lagi dalam satu jam." };

  let kode: string;
  const kini = waktuWIB();
  try {
    const { berlakuSejak, jamKeberatan } = await bacaParameter();
    if (!berlakuSejak) return { error: TIDAK_BISA };
    // Semua syarat ada di WHERE supaya tidak ada celah antara cek dan tulis.
    const [baris] = await db
      .update(p)
      .set({ keberatan_pada: kini, keberatan_alasan: alasan })
      .where(
        and(
          eq(p.id, id),
          tampil(penghuni.id_penghuni, berlakuSejak),
          eq(p.status, "dicatat"),
          isNull(p.void_pada),
          isNull(p.keberatan_pada),
          gt(p.diberitahu_pada, tambahJam(kini, -jamKeberatan)),
        ),
      )
      .returning({ kode: p.kode, jenis: p.jenis });
    if (!baris) return { error: TIDAK_BISA };
    kode = baris.kode || baris.jenis;
  } catch (e) {
    console.error("[banding] gagal menyimpan:", e instanceof Error ? e.name : e);
    return { error: "Gagal mengirim banding. Coba lagi sebentar." };
  }

  try {
    await db.insert(auditLog).values({
      ts: new Date().toISOString(),
      username: penghuni.id_penghuni,
      role: "penghuni",
      module_id: "pelanggaran-peraturan",
      action: "UPDATE",
      target: "pelanggaran_peraturan",
      row_ref: id,
      new_data: JSON.stringify({ keberatan_pada: kini, keberatan_alasan: alasan }),
      status: "sukses",
    });
  } catch (e) {
    console.error("[banding] gagal mencatat audit:", e instanceof Error ? e.name : e);
  }

  await kirimKePengelola({
    title: "Banding pelanggaran",
    body: `${penghuni.nama} (Kamar ${penghuni.no_kamar}) mengajukan banding atas ${kode}`,
  });
  revalidatePath("/kamar/poin");
  revalidatePath("/kamar");
  return { sukses: true };
}
