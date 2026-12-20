import { NextResponse } from "next/server";
import { z } from "zod";
import { cocokSecret } from "@/lib/cron-auth";
import { kirimLot } from "@/lib/push";

export const dynamic = "force-dynamic";

const teks = (maks: number) => z.string().min(1).max(maks);

const schema = z.object({
  daftar: z
    .array(
      z.object({
        langganan: z.object({ endpoint: z.url().max(1000), p256dh: teks(255), auth: teks(255) }),
        isi: z.object({ title: teks(200), body: teks(1000), url: z.string().max(500).optional() }),
      }),
    )
    .min(1)
    .max(10),
});

/**
 * Satu kelompok kecil pengiriman push. Dipanggil Worker ini sendiri lewat
 * binding (lihat kirimTerbagi di lib/push.ts) supaya tiap kelompok mendapat
 * jatah CPU sendiri. Endpoint publik secara jaringan, jadi dijaga CRON_SECRET.
 */
export async function POST(request: Request) {
  const rahasia = process.env.CRON_SECRET;
  if (!cocokSecret(request.headers.get("authorization"), rahasia ? `Bearer ${rahasia}` : undefined)) {
    return NextResponse.json({ error: "Tidak diizinkan" }, { status: 401 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });

  return NextResponse.json(await kirimLot(parsed.data.daftar));
}
