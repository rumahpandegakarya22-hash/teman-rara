"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { FlowButton } from "@/components/ui/flow-button";
import { MAKS_GAGAL, TEKS_GERBANG, layarSetelahGagal, tentukanLayar, type Layar } from "@/lib/gerbang-push";
import { bacaKeadaanPerangkat, daftarkanPerangkat, pantauKembaliKeAplikasi, sinkronkanLangganan } from "@/lib/push-klien";

/**
 * Halaman selalu dirender (tanpa kedipan bagi yang sudah mengizinkan). Bila izin belum
 * ada, layar penuh menutupi halaman dan isinya dinonaktifkan. Bukan batas keamanan.
 */
export default function GerbangPush({
  aktif,
  penghuniId,
  children,
}: {
  aktif: boolean;
  penghuniId: string;
  children: React.ReactNode;
}) {
  const [layar, setLayar] = useState<Layar | "memuat">("memuat");
  const [ios, setIos] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [jumlahGagal, setJumlahGagal] = useState(0);

  const periksa = useCallback(async () => {
    const keadaan = await bacaKeadaanPerangkat();
    const hasil = tentukanLayar(keadaan);
    setIos(keadaan.ios);
    if (hasil === "lolos") void sinkronkanLangganan(penghuniId);
    if (hasil !== "daftar_ulang") return setLayar(hasil);
    // Izin sudah ada tetapi perangkat belum terdaftar: daftarkan diam-diam, gagal = minta ulang.
    if ((await daftarkanPerangkat()) === "granted") return setLayar("lolos");
    setJumlahGagal(1);
    setLayar("aktifkan");
  }, [penghuniId]);

  // Izin dan langganan hanya bisa dibaca di peramban, jadi setelah mount (bukan saat render server).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (aktif) void periksa();
  }, [aktif, periksa]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Mengubah izin di Pengaturan lalu kembali ke aplikasi tidak memuat ulang halaman (terutama di iOS).
  useEffect(() => {
    if (!aktif) return;
    return pantauKembaliKeAplikasi(document, () => void periksa());
  }, [aktif, periksa]);

  if (!aktif) return <>{children}</>;

  const tampilGerbang = layar !== "memuat" && layar !== "lolos" && layar !== "daftar_ulang";

  const aktifkan = async () => {
    setSibuk(true);
    setGalat(null);
    const hasil = await daftarkanPerangkat();
    setSibuk(false);
    if (hasil === "granted") setLayar("lolos");
    else if (hasil === "denied") setLayar("ditolak");
    else if (hasil === "default") setGalat("Izin belum diberikan. Coba lagi.");
    else {
      const n = jumlahGagal + 1;
      setJumlahGagal(n);
      if (n >= MAKS_GAGAL) setLayar(layarSetelahGagal(n));
      else setGalat("Gagal mengaktifkan notifikasi. Coba lagi sebentar.");
    }
  };

  return (
    <>
      <div inert={tampilGerbang} aria-hidden={tampilGerbang || undefined}>
        {children}
      </div>

      {tampilGerbang && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="judul-gerbang"
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 overflow-y-auto bg-surface px-6 py-10 text-center"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-sunken">
            <BellRing size={24} className="text-action" aria-hidden />
          </span>
          <h1 id="judul-gerbang" className="t-h1">
            Aktifkan notifikasi untuk melanjutkan
          </h1>

          {layar === "pasang_layar_utama" && <p className="t-body max-w-[40ch] text-fg-secondary">{TEKS_GERBANG.ios}</p>}
          {layar === "ditolak" && <p className="t-body max-w-[40ch] text-fg-secondary">{TEKS_GERBANG.ditolak}</p>}
          {layar === "tidak_didukung" && <p className="t-body max-w-[40ch] text-fg-secondary">{TEKS_GERBANG.tidakDidukung}</p>}

          {(layar === "pasang_layar_utama" || layar === "ditolak") && (
            <button type="button" onClick={() => void periksa()} className="btn-anim min-h-12 rounded-md border border-line px-5 t-label">
              Periksa lagi
            </button>
          )}

          {layar === "aktifkan" && (
            <>
              <p className="t-body max-w-[40ch] text-fg-secondary">
                Teman Rara memakai notifikasi untuk update pengaduan, pengingat tagihan, dan pengumuman. Izin ini wajib untuk
                memakai aplikasi.
              </p>
              {!ios && <p className="t-body-sm max-w-[40ch] text-fg-secondary">{TEKS_GERBANG.android}</p>}
              {galat && (
                <p role="alert" className="t-body-sm max-w-[40ch] text-danger">
                  {galat}
                </p>
              )}
              <FlowButton
                type="button"
                onClick={aktifkan}
                disabled={sibuk}
                className="btn-anim mt-2 min-h-12 w-full max-w-xs rounded-md bg-action px-6 t-label text-on-action disabled:bg-sunken disabled:text-fg-disabled"
              >
                {sibuk ? "Memproses…" : TEKS_GERBANG.tombol}
              </FlowButton>
            </>
          )}
          <Link href="/" className="btn-anim mt-2 inline-flex min-h-12 items-center t-label text-action">
            Ke Papan Informasi
          </Link>
        </div>
      )}
    </>
  );
}
