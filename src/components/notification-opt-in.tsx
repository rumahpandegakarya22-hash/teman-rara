"use client";

import { useEffect, useState } from "react";
import { Bell, Check } from "lucide-react";
import { bacaKeadaanPerangkat, daftarkanPerangkat, sinkronkanLangganan } from "@/lib/push-klien";

type Status = "unsupported" | "default" | "granted" | "denied" | "loading";

export default function NotificationOptIn({ penghuniId }: { penghuniId: string }) {
  const [status, setStatus] = useState<Status>("loading");

  // Izin notifikasi hanya bisa dibaca di browser, jadi harus setelah mount (bukan saat render server).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (typeof Notification === "undefined" || !("serviceWorker" in navigator)) {
      setStatus("unsupported");
      return;
    }
    setStatus(Notification.permission as Status);
    // Izin sudah ada: tautkan perangkat ini ke penghuni (langganan dilepas saat keluar akun).
    if (Notification.permission === "granted") {
      void bacaKeadaanPerangkat().then((k) => (k.adaLangganan ? sinkronkanLangganan(penghuniId) : daftarkanPerangkat()));
    }
  }, [penghuniId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (status === "unsupported" || status === "loading" || status === "granted") return null;

  const aktifkan = async () => {
    setStatus("loading");
    await daftarkanPerangkat();
    // Status mengikuti izin sebenarnya; bila langganan gagal tetapi izin ada, gerbang mendaftarkan ulang.
    setStatus(Notification.permission as Status);
  };

  return (
    <div className="mb-6 flex items-center gap-3 rounded-lg border border-line bg-raised p-5 elev-1">
      <Bell size={24} className="shrink-0 text-action" aria-hidden />
      <div className="flex-1">
        <h2 className="t-h3">Aktifkan pemberitahuan</h2>
        <p className="t-body-sm mt-1 text-fg-secondary">
          {status === "denied"
            ? "Izin notifikasi ditolak. Aktifkan lewat pengaturan peramban."
            : "Dapatkan kabar saat ada pengumuman atau peraturan baru."}
        </p>
      </div>
      {status === "default" && (
        <button
          onClick={aktifkan}
          className="btn-anim min-h-12 shrink-0 rounded-md bg-action px-4 t-label text-on-action active:bg-action-pressed"
        >
          Aktifkan
        </button>
      )}
      {status === "denied" && <Check size={20} className="text-fg-disabled" aria-hidden />}
    </div>
  );
}
