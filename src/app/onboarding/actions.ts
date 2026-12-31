"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { activeTenant, trAccount } from "@/db/schema";
import { hpSama } from "@/lib/phone";
import { emailSama, namaSama } from "@/lib/email";
import { ambilIp } from "@/lib/ip";
import { cobaPakai } from "@/lib/rate-limit";

const schema = z.object({
  no_kamar: z.string().trim().regex(/^[0-9]{1,4}$/, "Nomor kamar berupa angka"),
  no_hp: z.string().trim().min(9, "Nomor HP tidak valid").max(20),
  nama: z.string().trim().min(2, "Nama wajib diisi").max(100),
});

export type OnboardingState = { error?: string };

/**
 * Klaim akun: hanya penghuni yang sedang tinggal yang boleh punya akun.
 * Bukti kepemilikan utama = email yang SUDAH DIVERIFIKASI Clerk sama dengan email
 * di baris `active_tenant` (nomor HP dan nama bukan rahasia, jadi hanya pelengkap).
 * Baris itu dihapus trigger saat check-out, jadi mantan penghuni otomatis tidak
 * bisa mendaftar.
 */
export async function klaimAkun(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  await auth.protect();
  const user = await currentUser();
  if (!user) return { error: "Sesi tidak valid. Coba masuk ulang." };

  // Batas per akun Clerk DAN per IP: penyerang bisa membuat banyak akun Clerk.
  const ip = ambilIp(await headers());
  const [perAkun, perIp] = await Promise.all([
    cobaPakai(`klaim-user:${user.id}`, 5, 900, undefined, "tutup"),
    cobaPakai(`klaim-ip:${ip}`, 120, 3600, undefined, "tutup"),
  ]);
  if (!perAkun.ok || !perIp.ok) {
    return { error: "Terlalu banyak percobaan. Coba lagi 15 menit lagi atau hubungi pengelola." };
  }

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data yang dikirim tidak valid." };
  }
  const { no_kamar, no_hp, nama } = parsed.data;

  // Sebab penolakan hanya berupa nama isian, tanpa nomor atau email.
  const tolak = (sebab: string, error: string) => {
    console.warn(`[klaim] ditolak kamar=${no_kamar} sebab=${sebab}`);
    return { error };
  };

  try {
    const [penghuni] = await db
      .select({
        id_penghuni: activeTenant.id_penghuni,
        no_hp: activeTenant.no_hp,
        nama: activeTenant.nama_lengkap,
        panggilan: activeTenant.nama_panggilan,
        email: activeTenant.email,
      })
      .from(activeTenant)
      .where(eq(activeTenant.no_kamar, no_kamar))
      .limit(1);

    const emailTerverifikasi = user.emailAddresses
      .filter((e) => e.verification?.status === "verified")
      .map((e) => e.emailAddress);
    // Email diperiksa lebih dulu. Sebelum lolos, pesannya sama untuk "kamar kosong" dan
    // "email beda"; rincian nama/HP hanya untuk pemilik email kamar itu.
    if (!penghuni?.id_penghuni || !emailTerverifikasi.some((e) => emailSama(e, penghuni.email))) {
      return tolak(
        penghuni?.id_penghuni ? "email" : "kamar",
        `Email akun ini (${emailTerverifikasi[0] ?? "belum diverifikasi"}) tidak cocok dengan data check-in kamar ${no_kamar}. Periksa nomor kamar, atau masuk dengan email yang kamu berikan saat check-in.`,
      );
    }
    const idPenghuni = penghuni.id_penghuni;
    const salah = [
      !namaSama(nama, penghuni.nama, penghuni.panggilan) && "Nama",
      !hpSama(penghuni.no_hp, no_hp) && "Nomor HP",
    ].filter(Boolean);
    if (salah.length) {
      return tolak(salah.join("+"), `${salah.join(" dan ")} tidak sama dengan data saat check-in. Perbaiki, atau hubungi pengelola.`);
    }

    const [sudahDiklaim] = await db
      .select({ clerk_user_id: trAccount.clerk_user_id })
      .from(trAccount)
      .where(eq(trAccount.id_penghuni, penghuni.id_penghuni))
      .limit(1);

    if (sudahDiklaim && sudahDiklaim.clerk_user_id !== user.id) {
      return tolak("sudah-tertaut", "Kamar ini sudah tertaut ke akun lain. Hubungi pengelola kalau ini keliru.");
    }

    // Klaim ulang oleh akun yang sama (mis. tombol ditekan dua kali) tidak dianggap error.
    if (!sudahDiklaim) {
      // clerk_user_id UNIQUE: penghuni yang check-in lagi dapat id_penghuni baru,
      // jadi tautan lama ke masa tinggal sebelumnya harus dilepas dulu.
      const [tautanLama] = await db
        .select({ id_penghuni: trAccount.id_penghuni })
        .from(trAccount)
        .where(eq(trAccount.clerk_user_id, user.id))
        .limit(1);
      if (tautanLama) {
        const [masihAktif] = await db
          .select({ id: activeTenant.id_penghuni })
          .from(activeTenant)
          .where(eq(activeTenant.id_penghuni, tautanLama.id_penghuni))
          .limit(1);
        if (masihAktif) {
          return tolak("akun-di-kamar-lain", "Akun ini sudah tertaut ke kamar lain. Hubungi pengelola kalau ini keliru.");
        }
      }
      await db.batch([
        db.delete(trAccount).where(eq(trAccount.clerk_user_id, user.id)),
        db.insert(trAccount).values({ id_penghuni: idPenghuni, clerk_user_id: user.id }),
      ]);
    }
  } catch (e) {
    console.error("[klaim] galat", e instanceof Error ? e.message : e);
    return { error: "Gagal menyimpan data. Coba lagi sebentar." };
  }

  redirect("/kamar");
}
