"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { activeTenant } from "@/db/schema";
import { hpSama, normalisasi62, normalisasiHp } from "@/lib/phone";
import { kirimKePengelola } from "@/lib/push";
import { cobaPakai } from "@/lib/rate-limit";
import { getPenghuniAktif } from "@/lib/tenant";

/**
 * Hanya email dan nomor HP yang boleh diubah penghuni (keputusan Owner).
 * Nama tidak, karena dipakai di invoice dan laporan bulanan.
 */
const profilSchema = z.object({
  email: z.email("Alamat email tidak valid").max(150),
  no_hp: z
    .string()
    .trim()
    .refine((v) => /^[0-9+\s().-]+$/.test(v) && /^0[0-9]{8,13}$/.test(normalisasiHp(v)), "Nomor HP tidak valid"),
});

export type ProfilState = { error?: string; sukses?: string };

export async function simpanProfil(_prev: ProfilState, formData: FormData): Promise<ProfilState> {
  const penghuni = await getPenghuniAktif();
  if (!penghuni) return { error: "Sesi tidak valid. Coba masuk ulang." };
  if (!(await cobaPakai(`profil:${penghuni.id_penghuni}`, 10, 3600)).ok) {
    return { error: "Terlalu banyak percobaan. Coba lagi nanti." };
  }

  const parsed = profilSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }

  // Disimpan dalam format 62xxx, sama dengan pendaftaran dan mayoritas data Ops.
  const hpBaru = normalisasi62(parsed.data.no_hp);
  try {
    await db
      .update(activeTenant)
      .set({
        email: parsed.data.email,
        no_hp: hpBaru,
        updated_at: new Date().toISOString(),
      })
      .where(eq(activeTenant.id_penghuni, penghuni.id_penghuni));
  } catch {
    return { error: "Gagal menyimpan perubahan." };
  }

  const perubahan: string[] = [];
  if (penghuni.email !== parsed.data.email) perubahan.push(`Email: ${penghuni.email ?? "-"} → ${parsed.data.email}`);
  if (!hpSama(penghuni.no_hp, hpBaru)) perubahan.push(`HP: ${penghuni.no_hp ?? "-"} → ${hpBaru}`);
  if (perubahan.length > 0) {
    await kirimKePengelola({
      title: "Penghuni ubah data kontak",
      body: [`${penghuni.nama} (Kamar ${penghuni.no_kamar})`, ...perubahan].join("\n"),
    });
  }

  revalidatePath("/profil");
  revalidatePath("/kamar");
  return { sukses: "Data kontak berhasil diperbarui." };
}
