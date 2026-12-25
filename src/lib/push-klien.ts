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
  } catch (e) {
    console.error("[push] pendaftaran perangkat gagal", e);
    return "gagal";
  }
}

/** Sebelum keluar akun: lepas langganan di server dan di peramban. Kegagalan tidak boleh menahan proses keluar. */
export async function lepasPerangkat(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) return;
    const reg = await siapSW(2000);
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    await sub.unsubscribe();
  } catch (e) {
    console.error("[push] gagal melepas perangkat", e);
  }
}

type DepSinkron = {
  storage?: Pick<Storage, "getItem" | "setItem">;
  ambilLangganan?: () => Promise<{ toJSON(): unknown } | null>;
  kirim?: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean }>;
};

/**
 * Perangkat yang sudah berlangganan di peramban dikirim ulang ke server sekali per sesi
 * penghuni: menautkan perangkat ke penghuni yang sedang masuk (termasuk bila sebelumnya
 * didaftarkan sebagai tamu atau oleh penghuni lain) dan mengaktifkan kembali barisnya.
 */
export async function sinkronkanLangganan(
  kunci: string,
  dep: DepSinkron = {},
): Promise<"dikirim" | "dilewati" | "tidak_ada" | "gagal"> {
  try {
    const storage = dep.storage ?? sessionStorage;
    const tanda = `push-sinkron:${kunci}`;
    if (storage.getItem(tanda)) return "dilewati";

    const ambil =
      dep.ambilLangganan ??
      (async () => {
        const reg = await siapSW();
        return reg ? reg.pushManager.getSubscription() : null;
      });
    const langganan = await ambil();
    if (!langganan) return "tidak_ada";

    const kirim = dep.kirim ?? ((url, init) => fetch(url, init));
    const res = await kirim("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(langganan.toJSON()),
    });
    if (!res.ok) return "gagal";
    storage.setItem(tanda, "1");
    return "dikirim";
  } catch {
    return "gagal";
  }
}

/** Panggil `periksa` setiap kali halaman kembali terlihat (mis. setelah mengubah izin di Pengaturan). Mengembalikan fungsi pembatal. */
export function pantauKembaliKeAplikasi(
  doc: {
    visibilityState: DocumentVisibilityState;
    addEventListener(jenis: "visibilitychange", f: () => void): void;
    removeEventListener(jenis: "visibilitychange", f: () => void): void;
  },
  periksa: () => void,
): () => void {
  const saatBerubah = () => {
    if (doc.visibilityState === "visible") periksa();
  };
  doc.addEventListener("visibilitychange", saatBerubah);
  return () => doc.removeEventListener("visibilitychange", saatBerubah);
}
