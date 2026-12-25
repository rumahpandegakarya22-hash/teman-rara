/** Captcha Cloudflare Turnstile. Hanya aktif bila kedua kunci terisi, supaya form tidak mati sebelum disetel. */
export function turnstileSiteKey(): string | null {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return siteKey && process.env.TURNSTILE_SECRET_KEY ? siteKey : null;
}

export async function verifikasiTurnstile(token: unknown, ip: string): Promise<boolean> {
  if (!turnstileSiteKey()) return true;
  if (typeof token !== "string" || !token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(10_000),
    });
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch (e) {
    console.error("[turnstile] verifikasi gagal:", e);
    return false;
  }
}
