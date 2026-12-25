import { CalendarClock, CheckCircle2, CircleAlert, CircleDashed, CircleDollarSign } from "lucide-react";
import AngkaNaik from "@/components/ui/angka-naik";
import { Baris as BarisTeks, TeksKartu } from "@/components/ui/teks-kartu";
import { formatRupiah, formatTanggal } from "@/lib/format";

type Status = "lunas" | "sebagian" | "nunggak" | "belum";

const TAMPILAN: Record<Status, { label: string; icon: typeof CheckCircle2; kelas: string }> = {
  lunas: { label: "Lunas", icon: CheckCircle2, kelas: "bg-[#E6F0E6] text-success" },
  sebagian: { label: "Bayar Sebagian", icon: CircleDollarSign, kelas: "bg-[#F5E7CC] text-warning" },
  nunggak: { label: "Nunggak", icon: CircleAlert, kelas: "bg-red-100 text-red-600" },
  belum: { label: "Belum Lunas", icon: CircleDashed, kelas: "bg-sunken text-fg-secondary" },
};

type Tagihan = {
  status: Status;
  no_inv: string;
  periode_awal: string | null;
  periode_akhir: string | null;
  tanggal_pembayaran: string | null;
  harga_sewa: number | null;
  tambahan_listrik: number | null;
  total_sewa: number | null;
  total_listrik: number | null;
  jatuh_tempo_cicilan?: string | null;
  nominal_cicilan?: number | null;
  cicilan?: { jenis: string | null; tanggal: string | null; nominal: number | null }[];
  subtotal: number | null;
  diskon: number | null;
  pajak: number | null;
  grand_total: number | null;
  jumlah_bulan: number | null;
  sisa: number;
};

function Baris({ label, nilai, tebal }: { label: string; nilai: string; tebal?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={`t-body-sm ${tebal ? "font-semibold" : "text-fg-secondary"}`}>{label}</span>
      <span className={`t-body-sm tabular-nums ${tebal ? "font-semibold" : ""}`}>{nilai}</span>
    </div>
  );
}

export default function DetailTagihan({ tagihan }: { tagihan: Tagihan }) {
  const { label, icon: Icon, kelas } = TAMPILAN[tagihan.status];
  const bulan = tagihan.jumlah_bulan ?? 1;
  let ke = 0;
  const riwayat = (tagihan.cicilan ?? []).map((c) => ({
    ...c,
    label: c.jenis === "potong_dp" ? "Potong DP" : c.jenis === "deposit_potong" ? "Potong deposit" : `Cicilan ${++ke}`,
  }));

  return (
    <section className="garis-cahaya garis-sekali rounded-lg border border-line bg-raised p-5 elev-1">
      <TeksKartu>
      <BarisTeks>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="t-overline truncate text-fg-secondary">{tagihan.no_inv}</p>
          <p className="t-h2 mt-1 tabular-nums">
            <AngkaNaik nilai={tagihan.grand_total ?? 0} dariNol durasi={0.6} />
          </p>
        </div>
        {/* Pembayaran sebagian sengaja tidak diberi label (keputusan Owner). */}
        {tagihan.status !== "sebagian" && (
          <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 t-label ${kelas}`}>
            <Icon size={16} aria-hidden />
            {label}
          </span>
        )}
      </div>
      </BarisTeks>

      <BarisTeks>
      {tagihan.periode_awal && tagihan.periode_akhir && (
        <p className="t-caption mt-2 text-fg-secondary">
          Periode {formatTanggal(tagihan.periode_awal)} sampai {formatTanggal(tagihan.periode_akhir)}
        </p>
      )}
      </BarisTeks>

      <BarisTeks>
      <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
        <Baris
          label={`Sewa ${bulan} bulan${tagihan.harga_sewa ? ` (${formatRupiah(tagihan.harga_sewa)}/bln)` : ""}`}
          nilai={formatRupiah(tagihan.total_sewa ?? 0)}
        />
        {(tagihan.total_listrik ?? 0) > 0 && (
          <Baris
            label={`Listrik tambahan${tagihan.tambahan_listrik ? ` (${formatRupiah(tagihan.tambahan_listrik)}/bln)` : ""}`}
            nilai={formatRupiah(tagihan.total_listrik ?? 0)}
          />
        )}
        {tagihan.subtotal != null && <Baris label="Subtotal" nilai={formatRupiah(tagihan.subtotal)} />}
        {(tagihan.diskon ?? 0) > 0 && (
          <Baris label="Diskon" nilai={`- ${formatRupiah(tagihan.diskon ?? 0)}`} />
        )}
        {(tagihan.pajak ?? 0) > 0 && <Baris label="Pajak" nilai={formatRupiah(tagihan.pajak ?? 0)} />}
        <div className="mt-1 border-t border-line pt-2">
          <Baris label="Total tagihan" nilai={formatRupiah(tagihan.grand_total ?? 0)} tebal />
        </div>
        {tagihan.status === "sebagian" && (
          <Baris label="Sisa belum dibayar" nilai={formatRupiah(tagihan.sisa)} />
        )}
      </div>

      {riwayat.length > 0 && (
        <ul aria-label="Cicilan yang sudah dibayar" className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
          {riwayat.map((c, i) => (
            <li key={i} className="t-body-sm flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0 text-success" aria-hidden />
                {c.label} · {formatTanggal(c.tanggal ?? "")} · <span className="font-semibold text-success">Lunas</span>
              </span>
              <span className="tabular-nums">{formatRupiah(c.nominal ?? 0)}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
        {tagihan.jatuh_tempo_cicilan && (
          <p className="t-body-sm flex items-center gap-2 font-semibold text-warning">
            <CalendarClock size={16} aria-hidden />
            Jatuh tempo cicilan {formatTanggal(tagihan.jatuh_tempo_cicilan)}
            {tagihan.nominal_cicilan ? ` · ${formatRupiah(tagihan.nominal_cicilan)}` : ""}
          </p>
        )}
        {tagihan.periode_akhir && (
          <p className="t-body-sm flex items-center gap-2 text-fg-secondary">
            <CalendarClock size={16} aria-hidden />
            {tagihan.jatuh_tempo_cicilan ? "Masa sewa berakhir" : "Jatuh tempo"} {formatTanggal(tagihan.periode_akhir)}
          </p>
        )}
        {tagihan.tanggal_pembayaran && (
          <p className="t-body-sm flex items-center gap-2 text-success">
            <CheckCircle2 size={16} aria-hidden />
            Dibayar {formatTanggal(tagihan.tanggal_pembayaran)}
          </p>
        )}
      </div>
      </BarisTeks>
      </TeksKartu>
    </section>
  );
}
