import { NextResponse } from "next/server";
import { getBuktiUrl } from "@/lib/poin/penghuni";
import { ambilGambar, TIPE_DIIZINKAN } from "@/lib/storage";
import { getPenghuniAktif } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const tolak = (error: string, status: number) => NextResponse.json({ error }, { status });
const tidakAda = () => tolak("Berkas tidak ditemukan", 404);

// Jenis dikunci: r2_penghuni_ (scan identitas) dan jenis lain tidak boleh lolos.
const BUKTI_R2 = /^\/api\/ops\/berkas\/(r2_pelanggaran_[0-9a-f]{32})$/;

/** Unggahan baru ada di R2, catatan lama berupa tautan Drive. */
function idBerkas(mentah: string): string | null {
  const r2 = BUKTI_R2.exec(mentah)?.[1];
  if (r2) return r2;
  if (!URL.canParse(mentah)) return null;
  const url = new URL(mentah);
  if (url.hostname !== "drive.google.com" && url.hostname !== "docs.google.com") return null;
  const id = url.pathname.match(/\/d\/([^/]+)/)?.[1] ?? url.searchParams.get("id") ?? "";
  // Awalan r2_ membuat ambilGambar membaca R2 (bisa berisi scan identitas), bukan Drive.
  return /^[A-Za-z0-9_-]{10,120}$/.test(id) && !id.startsWith("r2_") ? id : null;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const penghuni = await getPenghuniAktif();
  if (!penghuni) return tolak("Tidak diizinkan", 403);
  if (!/^\d{1,9}$/.test(id)) return tolak("Berkas tidak valid", 400);

  const mentah = await getBuktiUrl(penghuni.id_penghuni, Number(id));
  const fileId = mentah && idBerkas(mentah);
  if (!fileId) {
    if (mentah) console.error(`[bukti] bentuk tautan tidak dikenal pada catatan ${id}`);
    return tidakAda();
  }

  try {
    const { buffer, mime } = await ambilGambar(fileId);
    if (!(TIPE_DIIZINKAN as readonly string[]).includes(mime)) return tidakAda();
    return new NextResponse(new Uint8Array(buffer), {
      headers: { "Content-Type": mime, "Cache-Control": "private, no-store", "Content-Disposition": "inline" },
    });
  } catch (e) {
    const pesan = e instanceof Error ? e.message : String(e);
    console.error(`[bukti] gagal mengambil berkas catatan ${id}:`, pesan.replace(/https?:\/\/\S+/g, "<url>"));
    return tidakAda();
  }
}
