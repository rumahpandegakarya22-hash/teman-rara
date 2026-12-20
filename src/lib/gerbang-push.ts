// Logika murni (tanpa API peramban) supaya bisa diuji: layar apa yang tampil untuk keadaan perangkat tertentu.

export type KeadaanPerangkat = {
  /** Notification, serviceWorker, dan PushManager tersedia. */
  didukung: boolean;
  izin: "default" | "granted" | "denied";
  ios: boolean;
  /** Dibuka dari ikon Layar Utama, bukan tab peramban. */
  mandiri: boolean;
  adaLangganan: boolean;
};

export type Layar = "lolos" | "daftar_ulang" | "pasang_layar_utama" | "aktifkan" | "ditolak" | "tidak_didukung";

export function tentukanLayar(k: KeadaanPerangkat): Layar {
  if (k.ios && !k.mandiri) return "pasang_layar_utama";
  if (!k.didukung) return "tidak_didukung";
  if (k.izin === "denied") return "ditolak";
  if (k.izin === "granted") return k.adaLangganan ? "lolos" : "daftar_ulang";
  return "aktifkan";
}

/** Setelah sekian kali gagal mendaftarkan perangkat, jangan biarkan penghuni mengulang tanpa akhir. */
export const MAKS_GAGAL = 2;

export function layarSetelahGagal(jumlahGagal: number): Layar {
  return jumlahGagal >= MAKS_GAGAL ? "tidak_didukung" : "aktifkan";
}

export const TEKS_GERBANG = {
  ios: "Untuk perangkat iOS, tambahkan Teman Rara ke Layar Utama/Home Screen",
  android: "Gunakan Chrome dan jangan buka dari dalam WhatsApp atau Instagram.",
  ditolak: "Izin notifikasi ditolak. Ubah di pengaturan peramban atau perangkat, lalu muat ulang.",
  tidakDidukung: "Perangkat atau peramban ini belum mendukung notifikasi. Buka dengan Chrome atau Safari.",
  tombol: "Aktifkan notifikasi",
  aktif: "Notifikasi aktif di perangkat ini",
} as const;

/** Gerbang hanya untuk penghuni aktif dan hanya bila saklar GERBANG_PUSH bernilai "1". */
export function gerbangDiperlukan(saklar: string | undefined, statusSesi: string): boolean {
  return saklar === "1" && statusSesi === "aktif";
}
