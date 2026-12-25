import Link from "next/link";
import { ChevronRight, History } from "lucide-react";
import { Baris, TeksKartu } from "@/components/ui/teks-kartu";

/** Pintu masuk ke halaman Riwayat Pembayaran. */
export default function RiwayatPembayaranSoon() {
  return (
    <Link
      href="/kamar/riwayat"
      className="btn-anim angkat garis-cahaya flex h-full items-center gap-3 rounded-lg border border-line bg-raised p-5 elev-1"
    >
      <History size={20} className="shrink-0 text-action" aria-hidden />
      <TeksKartu className="flex-1">
        <Baris className="t-h3">Riwayat Pembayaran</Baris>
        <Baris className="t-caption text-fg-secondary">Semua invoice sewa dan statusnya</Baris>
      </TeksKartu>
      <ChevronRight size={20} className="shrink-0 text-fg-secondary" aria-hidden />
    </Link>
  );
}
