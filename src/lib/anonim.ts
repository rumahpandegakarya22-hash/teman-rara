import "server-only";

const secret = () => process.env.ANONIM_SECRET ?? "";

export function anonimSiap(): boolean {
  return secret().length >= 32;
}

/** HMAC per masukan: dua masukan dari orang yang sama tidak bisa dikaitkan tanpa secret. */
export async function kodeSamaran(idPenghuni: string, idMasukan: string): Promise<string> {
  if (!anonimSiap()) throw new Error("ANONIM_SECRET belum diisi (minimal 32 karakter)");
  const enc = new TextEncoder();
  const kunci = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const tanda = await crypto.subtle.sign("HMAC", kunci, enc.encode(`${idPenghuni}:${idMasukan}`));
  return Array.from(new Uint8Array(tanda), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Untuk log: message milik DrizzleQueryError memuat parameter query, jadi hanya cause yang dipakai. */
export function pesanAman(e: unknown): string {
  if (!(e instanceof Error)) return "Error";
  return e.cause instanceof Error ? `${e.name}: ${e.cause.message}` : e.name;
}
