import { NextResponse } from "next/server";
import { z } from "zod";
import { getPengumuman } from "@/lib/board";
import { getPenghuniAktif } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function GET(request: Request) {
  if (!(await getPenghuniAktif())) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: "Parameter tidak valid" }, { status: 400 });
  }

  try {
    const { limit, offset } = parsed.data;
    return NextResponse.json({ data: await getPengumuman(limit, offset), limit, offset });
  } catch {
    return NextResponse.json({ error: "Gagal memuat pengumuman" }, { status: 500 });
  }
}
