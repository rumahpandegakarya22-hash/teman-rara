// Fungsi sisi peramban untuk izin dan langganan push. Hanya dipanggil dari komponen klien.
import type { KeadaanPerangkat } from "@/lib/gerbang-push";

export function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** serviceWorker.ready tidak pernah selesai bila pendaftaran SW gagal (mis. mode privat), jadi dibatasi waktu. */
async function siapSW(batasMs = 5000): Promise<ServiceWorkerRegistration | null> {
  const batas = new Promise<null>((selesai) => setTimeout(() => selesai(null), batasMs));
  return Promise.race([navigator.serviceWorker.ready, batas]).catch(() => null);
}

export async function bacaKeadaanPerangkat(): Promise<KeadaanPerangkat> {
  const didukung = "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const mandiri =
    (navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
  const izin = didukung ? Notification.permission : "default";

  let adaLangganan = false;
  if (didukung && izin === "granted") {
    const reg = await siapSW();
    adaLangganan = reg ? (await reg.pushManager.getSubscription()) !== null : false;
  }
  return { didukung, izin, ios, mandiri, adaLangganan };
}

/**
 * Minta izin lalu daftarkan perangkat ke server. requestPermission harus menjadi
 * await PERTAMA dan dipanggil dari handler ketukan (syarat iOS).
 */
export async function daftarkanPerangkat(): Promise<"granted" | "denied" | "default" | "gagal"> {
  try {
    const izin = await Notification.requestPermission();
    if (izin !== "granted") return izin;

    const kunci = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const reg = await siapSW();
    if (!kunci || !reg) return "gagal";

    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(kunci) }));
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub.toJSON()),
    });
    return res.ok ? "granted" : "gagal";
  } catch {
    return "gagal";
  }
}
