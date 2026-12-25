import { NextResponse } from "next/server";
import { kirimPdfDrive } from "@/lib/drive-pdf";
import { kontrakAktif, NAMA_KONTRAK } from "@/lib/kontrak";
import { ambilIp } from "@/lib/ip";
import { cobaPakai } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Publik (calon penghuni belum punya akun), tapi hanya hidup selagi fitur aktif.
export async function GET(request: Request) {
  // Tiap permintaan memanggil Google Drive, jadi dibatasi per IP.
  if (!(await cobaPakai(`kontrak:${ambilIp(request.headers)}`, 30, 600)).ok) {
    return NextResponse.json({ error: "Terlalu banyak permintaan." }, { status: 429 });
  }
  if (!(await kontrakAktif())) {
    return NextResponse.json({ error: "Tidak tersedia." }, { status: 404 });
  }
  const folderId = process.env.DRIVE_FOLDER_DOKUMEN_INTERNAL;
  if (!folderId) {
    console.error("[kontrak] DRIVE_FOLDER_DOKUMEN_INTERNAL belum diset.");
    return NextResponse.json({ error: "Layanan dokumen belum dikonfigurasi." }, { status: 503 });
  }
  return kirimPdfDrive(NAMA_KONTRAK, folderId, "kontrak");
}
