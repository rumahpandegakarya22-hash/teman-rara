import GerbangPush from "@/components/gerbang-push";
import { gerbangDiperlukan } from "@/lib/gerbang-push";
import { getSesiPenghuni } from "@/lib/tenant";

/** Membungkus halaman penghuni. Saklar mati = tidak ada kueri sesi tambahan dan tidak ada gerbang. */
export default async function PembungkusGerbang({ children }: { children: React.ReactNode }) {
  const saklar = process.env.GERBANG_PUSH;
  if (saklar !== "1") return <>{children}</>;

  const sesi = await getSesiPenghuni();
  return <GerbangPush aktif={gerbangDiperlukan(saklar, sesi.status)}>{children}</GerbangPush>;
}
