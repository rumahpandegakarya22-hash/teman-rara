"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2 } from "lucide-react";
import { TEKS_GERBANG, tentukanLayar, type Layar } from "@/lib/gerbang-push";
import { bacaKeadaanPerangkat, daftarkanPerangkat } from "@/lib/push-klien";

/** Status notifikasi di perangkat ini. Tidak ada saklar: izin push wajib untuk memakai aplikasi. */
export default function PengaturanNotifikasi() {
  const [layar, setLayar] = useState<Layar | "memuat">("memuat");
  const [sibuk, setSibuk] = useState(false);

  const periksa = useCallback(async () => setLayar(tentukanLayar(await bacaKeadaanPerangkat())), []);

  // Izin dan langganan hanya bisa dibaca di peramban, jadi setelah mount (bukan saat render server).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    void periksa();
  }, [periksa]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const aktifkan = async () => {
    setSibuk(true);
    await daftarkanPerangkat();
    await periksa();
    setSibuk(false);
  };

  const aktif = layar === "lolos";
  const bisaDiaktifkan = layar === "aktifkan" || layar === "daftar_ulang";
  const pesan =
    layar === "memuat"
      ? "Memeriksa perangkat ini…"
      : aktif
        ? TEKS_GERBANG.aktif
        : layar === "pasang_layar_utama"
          ? TEKS_GERBANG.ios
          : layar === "ditolak"
            ? TEKS_GERBANG.ditolak
            : layar === "tidak_didukung"
              ? TEKS_GERBANG.tidakDidukung
              : "Notifikasi belum aktif di perangkat ini";

  return (
    <div className="rounded-lg border border-line bg-raised p-5">
      <div className="flex items-start gap-3">
        {aktif ? (
          <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-success" aria-hidden />
        ) : (
          <BellRing size={20} className="mt-0.5 shrink-0 text-fg-secondary" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <p className="t-body font-medium">Notifikasi</p>
          <p className="t-caption text-fg-secondary">{pesan}</p>
        </div>
        {bisaDiaktifkan && (
          <button
            type="button"
            onClick={aktifkan}
            disabled={sibuk}
            className="btn-anim min-h-12 shrink-0 rounded-md bg-action px-4 t-label text-on-action active:bg-action-pressed disabled:bg-sunken disabled:text-fg-disabled"
          >
            {sibuk ? "Memproses…" : TEKS_GERBANG.tombol}
          </button>
        )}
      </div>
      <p className="t-caption mt-3 border-t border-line pt-3 text-fg-secondary">
        Pengumuman, status pengaduan, dan pengingat tagihan dikirim ke perangkat yang sudah memberi izin.
      </p>
    </div>
  );
}
