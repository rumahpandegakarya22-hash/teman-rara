import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { trCheckoutRequest } from "@/db/schema";

/** Pengajuan checkout terbaru penghuni (status apa pun) untuk ditampilkan. */
export async function getCheckoutRequestTerakhir(idPenghuni: string) {
  const [row] = await db
    .select()
    .from(trCheckoutRequest)
    .where(eq(trCheckoutRequest.id_penghuni, idPenghuni))
    .orderBy(desc(trCheckoutRequest.created_at))
    .limit(1);
  return row ?? null;
}

/** True kalau penghuni masih punya pengajuan checkout yang menunggu diproses. */
export async function adaCheckoutMenunggu(idPenghuni: string) {
  const [row] = await db
    .select({ id: trCheckoutRequest.id })
    .from(trCheckoutRequest)
    .where(and(eq(trCheckoutRequest.id_penghuni, idPenghuni), eq(trCheckoutRequest.status, "Menunggu")))
    .limit(1);
  return !!row;
}
