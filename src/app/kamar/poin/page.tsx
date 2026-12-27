import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ShieldCheck } from "lucide-react";
import EmptyState from "@/components/empty-state";
import FormBanding from "@/components/form-banding";
import SewaBerakhir from "@/components/sewa-berakhir";
import { StaggerContainer, StaggerItem } from "@/components/ui/stagger";
import { formatRupiah, formatTanggal, formatWaktuWIB } from "@/lib/format";
import { wajibMasuk } from "@/lib/guard";
import { getPoinPenghuni, type CatatanPenghuni } from "@/lib/poin/penghuni";
import { getSesiPenghuni } from "@/lib/tenant";

export const dynamic = "force-dynamic";

function labelStatus({ status, batasBanding }: CatatanPenghuni) {
  switch (status) {
    case "bisa_banding":
      return `Bisa dibanding sampai ${formatWaktuWIB(batasBanding!)}`;
    case "diproses":
      return "Banding diproses";
    case "berlaku":
      return "Berlaku";
    case "banding_diterima":
      return "Banding diterima";
    case "dibatalkan":
      return "Dibatalkan";
  }
}

const LABEL_SANKSI: Record<string, string> = {
  belum_dilaksanakan: "Belum dilaksanakan",
  selesai: "Selesai",
};

export default async function PoinPage() {
  await wajibMasuk("/kamar/poin");

  const sesi = await getSesiPenghuni();
  if (sesi.status === "belum_klaim") redirect("/onboarding");
  if (sesi.status !== "aktif") return <SewaBerakhir />;

  const poin = await getPoinPenghuni(sesi.penghuni.id_penghuni);

  return (
    <main className="px-4 pt-4">
      <Link href="/kamar" className="btn-anim -ml-2 inline-flex min-h-12 items-center gap-1 px-2 t-label text-fg-secondary">
        <ChevronLeft size={20} className="icon-flow" aria-hidden />
        Kamar
      </Link>

      <h1 className="t-h1 mb-6 mt-2">Poin Pelanggaran</h1>

      {!poin || poin.catatan.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Belum ada catatan"
          description={poin ? "Tidak ada catatan pelanggaran atas namamu." : "Poin pelanggaran belum diberlakukan."}
        />
      ) : (
        <StaggerContainer className="flex flex-col gap-3">
          <StaggerItem>
            <section className="rounded-lg border border-line bg-raised p-5 elev-1">
              <p className="t-caption text-fg-secondary">Total poin aktif</p>
              <p className="t-h1 tabular-nums">{poin.total}</p>
              {poin.hangusBerikut && (
                <p className="t-caption mt-1 text-fg-secondary">
                  Poin terdekat hangus {formatTanggal(poin.hangusBerikut)}
                </p>
              )}
            </section>
          </StaggerItem>

          {poin.catatan.map((c) => (
            <StaggerItem key={c.id}>
              <article className="rounded-lg border border-line bg-raised p-5 elev-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="t-overline text-fg-secondary">
                      {formatTanggal(c.tanggal)}
                      {c.kode && ` · ${c.kode}`}
                    </p>
                    <h2 className="t-h3 mt-1">{c.nama}</h2>
                  </div>
                  <p className="t-label shrink-0 tabular-nums">{c.poin} poin</p>
                </div>
                <p className="t-body-sm mt-2 whitespace-pre-line break-words">{c.deskripsi}</p>
                <p
                  className={`mt-3 inline-block rounded-md px-3 py-1 t-label ${
                    c.status === "bisa_banding" ? "bg-amber-200 text-amber-900" : "bg-sunken text-fg-secondary"
                  }`}
                >
                  {labelStatus(c)}
                </p>
                {c.status === "diproses" && (
                  <p className="t-caption mt-2 text-fg-secondary">Menunggu keputusan pengelola.</p>
                )}
                {c.adaBukti && (
                  <a
                    href={`/api/pelanggaran/${c.id}/bukti`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-anim flex min-h-12 w-fit items-center t-label text-action"
                  >
                    Lihat bukti
                  </a>
                )}
                {(c.status === "bisa_banding" || c.status === "diproses") && (
                  <div>
                    <FormBanding id={c.id} bisa={c.status === "bisa_banding"} />
                  </div>
                )}
              </article>
            </StaggerItem>
          ))}

          {/* Baris sanksi bisa menyusul (dibuat aplikasi Ops), jadi daftar kosong tidak disebut "tanpa sanksi". */}
          {poin.sanksi.length > 0 && (
            <StaggerItem>
              <section aria-labelledby="judul-sanksi" className="mt-3">
                <h2 id="judul-sanksi" className="t-h3 mb-3">
                  Sanksi
                </h2>
                <ul className="flex flex-col gap-2">
                  {poin.sanksi.map((s) => (
                    <li key={s.id} className="rounded-md border border-line bg-raised p-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="t-body-sm font-medium">{s.nama}</p>
                        {s.denda > 0 && <p className="t-body-sm shrink-0 tabular-nums">{formatRupiah(s.denda)}</p>}
                      </div>
                      <p className="t-caption mt-1 text-fg-secondary">
                        {s.jatuhTempo && `Jatuh tempo ${formatTanggal(s.jatuhTempo)} · `}
                        {LABEL_SANKSI[s.status] ?? s.status}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            </StaggerItem>
          )}
        </StaggerContainer>
      )}
    </main>
  );
}
