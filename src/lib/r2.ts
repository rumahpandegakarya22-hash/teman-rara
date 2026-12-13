import "server-only";
import { AwsClient } from "aws4fetch";

// Format ID dan kunci objek dipakai bersama aplikasi operasional (src/lib/core/berkas.ts di sana).
const ID_R2 = /^r2_([a-z-]{1,40})_[0-9a-f]{32}$/;

export const jenisDariId = (id: string): string | null => ID_R2.exec(id)?.[1] ?? null;

export const r2Siap = (): boolean =>
  Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET,
  );

async function panggil(jenis: string, id: string, init?: RequestInit): Promise<Response> {
  const klien = new AwsClient({
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    service: "s3",
    region: "auto",
    retries: 2, // bawaan 10: terlalu lama untuk penghuni yang menunggu
  });
  // R2_ENDPOINT hanya untuk bucket berjurisdiksi khusus (mis. EU).
  const dasar = process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const res = await klien.fetch(`${dasar}/${process.env.R2_BUCKET}/${jenis}/${id}`, init);
  if (!res.ok) throw new Error(`R2 ${init?.method ?? "GET"} gagal (${res.status})`);
  return res;
}

/** Simpan berkas; mengembalikan ID-nya. */
export async function simpanR2(jenis: string, isi: Uint8Array<ArrayBuffer>, mime: string): Promise<string> {
  const id = `r2_${jenis}_${crypto.randomUUID().replaceAll("-", "")}`;
  await panggil(jenis, id, { method: "PUT", headers: { "Content-Type": mime }, body: isi });
  return id;
}

export async function ambilR2(jenis: string, id: string): Promise<{ buffer: Buffer; mime: string }> {
  const res = await panggil(jenis, id);
  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    mime: res.headers.get("content-type") || "application/octet-stream",
  };
}
