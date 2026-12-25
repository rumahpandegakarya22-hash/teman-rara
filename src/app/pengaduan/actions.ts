"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tenantComplain, trComplainPhoto, trComplainSync, trMasukanAnonim } from "@/db/schema";
import {
  JENIS_MASUKAN,
  KATEGORI,
  KELOMPOK,
  LABEL_KATEGORI,
  STATUS_BISA_BATAL,
  SUBKATEGORI,
  beridentitas,
  keCategory,
  teksKategori,
} from "@/lib/kategori";
import { anonimSiap, kodeSamaran, pesanAman } from "@/lib/anonim";
import { simpanGambar, validasiBerkas } from "@/lib/storage";
import { getPenghuniAktif } from "@/lib/tenant";
import { hariIniWIB } from "@/lib/waktu";
import { kirimKePengelola } from "@/lib/push";
import { cobaPakai } from "@/lib/rate-limit";

const MAKS_FOTO = 3;
const MAKS_ANONIM_PER_HARI = 5;

const schema = z.object({
  jenis: z.enum(JENIS_MASUKAN),
  subkategori: z.string({ error: "Pilih kategorinya dulu." }),
  title: z.string().trim().min(3, "Judul minimal 3 karakter").max(100),
  description: z.string().trim().min(10, "Ceritakan kendalanya minimal 10 karakter").max(2000),
});

export type PengaduanState = { error?: string };

/** Format id mengikuti handler existing di kost-tiga-dara: CMP-YYYYMMDD-xxxxxxxx. */
function buatIdComplain(tanggal: string) {
  return `CMP-${tanggal.replace(/-/g, "")}-${crypto.randomUUID().slice(0, 8)}`;
}

export async function kirimPengaduan(
  _prev: PengaduanState,
  formData: FormData,
): Promise<PengaduanState> {
  const penghuni = await getPenghuniAktif();
  if (!penghuni) return { error: "Kamu belum terhubung ke kamar mana pun." };

  const parsed = schema.safeParse({
    jenis: formData.get("jenis"),
    subkategori: formData.get("subkategori"),
    title: formData.get("title"),
    description: formData.get("description"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data yang dikirim tidak valid." };
  }

  const { jenis, subkategori, title, description } = parsed.data;

  // Saran & Kritik tidak berkelompok; kiriman `kelompok` dari klien diabaikan.
  const kelompok =
    jenis === "Komplain" ? (KELOMPOK.find((k) => k === formData.get("kelompok")) ?? null) : null;
  const category =
    jenis === "Komplain"
      ? kelompok && SUBKATEGORI[kelompok].includes(subkategori)
        ? keCategory(subkategori)
        : null
      : (KATEGORI.find((k) => LABEL_KATEGORI[k] === subkategori) ?? null);
  if (!category) return { error: "Pilih kategorinya dulu." };

  let kategori_lainnya: string | null = null;
  if (subkategori === "Lainnya") {
    kategori_lainnya = String(formData.get("kategori_lainnya") ?? "").trim();
    if (kategori_lainnya.length < 3 || kategori_lainnya.length > 100) {
      return { error: "Sebutkan lainnya, 3 sampai 100 karakter." };
    }
  }
  const kolomKategori = { category, kelompok, subkategori, kategori_lainnya };

  const tanggalKirim = hariIniWIB();

  // Jalur anonim: tidak ada identitas atau foto. Kunci rate limit berupa HMAC, bukan id penghuni.
  if (!beridentitas(jenis, kelompok, subkategori)) {
    if (!anonimSiap()) {
      return { error: "Masukan anonim belum bisa dikirim. Hubungi pengelola." };
    }
    const kunci = await kodeSamaran(penghuni.id_penghuni, `batas:${tanggalKirim}`);
    if (!(await cobaPakai(`anonim:${kunci}`, MAKS_ANONIM_PER_HARI, 86_400)).ok) {
      return { error: "Batas masukan anonim hari ini sudah tercapai. Coba lagi besok." };
    }
    try {
      const id = `ANM-${crypto.randomUUID()}`;
      await db.insert(trMasukanAnonim).values({
        ...kolomKategori,
        id,
        kode_samaran: await kodeSamaran(penghuni.id_penghuni, id),
        jenis,
        judul: title,
        isi: description,
        periode: tanggalKirim.slice(0, 7),
      });
    } catch (e) {
      console.error("[pengaduan] simpan masukan anonim gagal:", pesanAman(e));
      return { error: "Gagal menyimpan masukan. Coba lagi sebentar." };
    }
    if (jenis === "Komplain") {
      await kirimKePengelola({
        title: `Komplain anonim baru [${teksKategori(kolomKategori)}]`,
        body: title,
      });
    }
    revalidatePath("/pengaduan");
    redirect("/pengaduan?terkirim=1");
  }

  const berkas = formData.getAll("foto").filter((f): f is File => f instanceof File && f.size > 0);
  if (berkas.length > MAKS_FOTO) return { error: `Maksimal ${MAKS_FOTO} foto.` };
  for (const f of berkas) {
    const cek = await validasiBerkas(f);
    if (!cek.ok) return { error: cek.pesan };
  }

  const tanggal = tanggalKirim;
  const idComplain = buatIdComplain(tanggal);

  try {
    // Berkas ditulis lebih dulu: kalau gagal, tidak ada pengaduan yang terlanjur
    // tersimpan tanpa foto yang dijanjikan pengguna.
    const urls = await Promise.all(berkas.map((f) => simpanGambar(f, "aduan")));

    await db.transaction(async (tx) => {
      // Pengaduan masuk ke tabel existing supaya pengelola cukup memakai satu
      // dashboard. Strukturnya tidak diubah, hanya baris baru.
      await tx.insert(tenantComplain).values({
        id_complain: idComplain,
        id_penghuni: penghuni.id_penghuni,
        ...kolomKategori,
        title,
        description,
        status: "Menunggu",
        reported_at: tanggal,
      });

      // Catat status awal supaya cron tidak mengira ini perubahan dan
      // mengirim notifikasi palsu ke pelapor.
      await tx.insert(trComplainSync).values({
        id_complain: idComplain,
        last_status: "Menunggu",
        last_notified_at: new Date().toISOString(),
      });

      if (urls.length > 0) {
        await tx.insert(trComplainPhoto).values(
          urls.map((url, i) => ({
            id_complain: idComplain,
            id_penghuni: penghuni.id_penghuni,
            file_url: url,
            file_type: berkas[i].type,
            file_size: berkas[i].size,
          })),
        );
      }
    });
  } catch (e) {
    console.error("[pengaduan] simpan pengaduan gagal:", pesanAman(e));
    return { error: "Gagal menyimpan pengaduan. Coba lagi sebentar." };
  }

  await kirimKePengelola({
    title: "Pengaduan baru",
    body: `${penghuni.nama} (Kamar ${penghuni.no_kamar}) [${teksKategori(kolomKategori)}]: ${title}`,
  });
  revalidatePath("/pengaduan");
  redirect(`/pengaduan/${idComplain}`);
}

export type BatalState = { error?: string };

/**
 * Batalkan pengaduan sendiri. Hanya boleh selagi belum disentuh pengelola —
 * begitu statusnya Diproses, pekerjaan mungkin sudah berjalan di lapangan dan
 * membatalkannya sepihak akan membuat catatan operasional tidak cocok.
 *
 * Baris TIDAK dihapus: pengaduan adalah jejak keluhan, dan angka "berapa yang
 * dibatalkan" ikut jadi bahan evaluasi. Statusnya diubah, bukan dibuang.
 *
 * `tr_complain_sync` sengaja tidak disentuh — perbedaan status dengan tabel itu
 * yang membuat cron harian tahu ada perubahan untuk dinotifikasikan.
 */
export async function batalkanPengaduan(
  _prev: BatalState,
  formData: FormData,
): Promise<BatalState> {
  const penghuni = await getPenghuniAktif();
  if (!penghuni) return { error: "Kamu belum terhubung ke kamar mana pun." };

  const id = String(formData.get("id_complain") ?? "").trim();
  if (!id) return { error: "Pengaduan tidak dikenali." };

  try {
    // Filter id_penghuni bukan sekadar validasi: tanpa itu, id tebakan bisa
    // dipakai membatalkan pengaduan orang lain.
    const hasil = await db
      .update(tenantComplain)
      .set({ status: "Dibatalkan", resolved_at: hariIniWIB() })
      .where(
        and(
          eq(tenantComplain.id_complain, id),
          eq(tenantComplain.id_penghuni, penghuni.id_penghuni),
          inArray(tenantComplain.status, STATUS_BISA_BATAL),
        ),
      )
      .returning({ id: tenantComplain.id_complain });

    if (hasil.length === 0) {
      return { error: "Pengaduan ini sudah ditangani pengelola, jadi tidak bisa dibatalkan lagi." };
    }
  } catch {
    return { error: "Gagal membatalkan pengaduan. Coba lagi sebentar." };
  }

  revalidatePath("/pengaduan");
  revalidatePath(`/pengaduan/${id}`);
  return {};
}

/** Seperti batalkanPengaduan, tapi pemiliknya dibuktikan lewat kode samaran. */
export async function batalkanMasukanAnonim(
  _prev: BatalState,
  formData: FormData,
): Promise<BatalState> {
  const penghuni = await getPenghuniAktif();
  if (!penghuni) return { error: "Kamu belum terhubung ke kamar mana pun." };

  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { error: "Masukan tidak dikenali." };
  if (!anonimSiap()) return { error: "Masukan anonim belum bisa dibatalkan. Hubungi pengelola." };

  try {
    const [baris] = await db
      .select({ kode_samaran: trMasukanAnonim.kode_samaran })
      .from(trMasukanAnonim)
      .where(eq(trMasukanAnonim.id, id))
      .limit(1);
    // Pesan sama untuk "tidak ada" dan "milik orang lain".
    if (!baris || baris.kode_samaran !== (await kodeSamaran(penghuni.id_penghuni, id))) {
      return { error: "Masukan tidak dikenali." };
    }

    const hasil = await db
      .update(trMasukanAnonim)
      .set({ status: "Dibatalkan" })
      .where(and(eq(trMasukanAnonim.id, id), inArray(trMasukanAnonim.status, STATUS_BISA_BATAL)))
      .returning({ id: trMasukanAnonim.id });

    if (hasil.length === 0) {
      return { error: "Masukan ini sudah ditangani pengelola, jadi tidak bisa dibatalkan lagi." };
    }
  } catch (e) {
    console.error("[pengaduan] batal masukan anonim gagal:", pesanAman(e));
    return { error: "Gagal membatalkan masukan. Coba lagi sebentar." };
  }

  revalidatePath("/pengaduan");
  return {};
}
