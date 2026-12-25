import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// Domain Clerk berbeda antara dev dan production; keduanya tersandi di publishable key.
const clerk = (() => {
  const kunci = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  const host = Buffer.from(kunci.split("_")[2] ?? "", "base64").toString().replace(/\$$/, "");
  return /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : "";
})();

// Masih report-only: pelanggaran hanya muncul di konsol peramban, tidak ada yang diblokir.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${clerk} https://challenges.cloudflare.com`,
  `connect-src 'self' ${clerk} https://clerk-telemetry.com`,
  "img-src 'self' data: blob: https://img.clerk.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "frame-src 'self' blob: https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // @libsql/client butuh binding WebSocket asli (bukan polyfill nodejs_compat)
  // saat jalan di Workers runtime.
  serverExternalPackages: ["@libsql/isomorphic-ws"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=()" },
          { key: "Content-Security-Policy-Report-Only", value: CSP },
        ],
      },
      // Pratinjau kontrak di formulir pendaftaran memakai iframe dari domain sendiri.
      { source: "/api/kontrak", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

initOpenNextCloudflareForDev();

export default nextConfig;
