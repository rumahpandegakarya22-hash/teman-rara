// Uji beban halaman Kamar (hanya membaca): 30 user selama 40 detik.
// PowerShell:  $env:COOKIE = '<isi header Cookie dari DevTools>'  lalu  k6 run scripts/beban.js
// Token login Clerk berumur 60 detik, jadi salin cookie sesaat sebelum menjalankan.
// Jangan commit atau kirim cookie ke siapa pun.
import http from "k6/http";
import { check, fail, sleep } from "k6";

export const options = {
  vus: 30,
  duration: "40s",
  thresholds: {
    checks: ["rate>0.99"],
    http_req_duration: ["p(95)<3000"],
  },
};

const URL_KAMAR = "https://teman-rara.rumahpandegakarya22.workers.dev/kamar";

export default function ujiKamar() {
  if (!__ENV.COOKIE) fail("COOKIE belum diisi");
  const r = http.get(URL_KAMAR, { headers: { Cookie: __ENV.COOKIE }, redirects: 0 });
  check(r, {
    "halaman lengkap": (res) => res.status === 200 && res.body.includes("Sewa") && res.body.includes("</html>"),
  });
  sleep(3 + Math.random() * 4); // jeda membaca 3-7 detik
}
