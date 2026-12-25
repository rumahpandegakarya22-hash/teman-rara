import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, MessageSquareWarning, Plus } from "lucide-react";
import EmptyState from "@/components/empty-state";
import SewaBerakhir from "@/components/sewa-berakhir";
import StatusPengaduan from "@/components/status-pengaduan";
import TombolBatalPengaduan from "@/components/tombol-batal-pengaduan";
import { batalkanMasukanAnonim } from "@/app/pengaduan/actions";
import { StaggerContainer, StaggerGroup, StaggerItem } from "@/components/ui/stagger";
import { Baris, TeksKartu } from "@/components/ui/teks-kartu";
import { formatBulan, formatTanggal } from "@/lib/format";
import { wajibMasuk } from "@/lib/guard";
import { LABEL_KATEGORI, normalisasiStatus, STATUS_BISA_BATAL, teksKategori } from "@/lib/kategori";
import { getDaftarMasukan, getDaftarPengaduan, getMasukanAnonim } from "@/lib/request";
import { getSesiPenghuni } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export default async function PengaduanPage({
  searchParams,
}: {
  searchParams: Promise<{ terkirim?: string }>;
}) {
  await wajibMasuk("/pengaduan");

  const sesi = await getSesiPenghuni();
  if (sesi.status === "belum_klaim") redirect("/onboarding");
  if (sesi.status !== "aktif") return <SewaBerakhir />;
  const { penghuni } = sesi;

  const [daftar, anonim, masukan, { terkirim }] = await Promise.all([
    getDaftarPengaduan(penghuni.id_penghuni),
    getMasukanAnonim(penghuni.id_penghuni),
    getDaftarMasukan(penghuni.id_penghuni),
    searchParams,
  ]);

  return (
    <main className="px-4 pt-6">
    <StaggerContainer className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <StaggerItem className="lg:col-span-2">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="t-h1">Pengaduan</h1>
          <p className="t-body-sm mt-2 text-fg-secondary">
            Laporkan kerusakan atau kendala di kamarmu, lalu pantau penanganannya.
          </p>
        </div>
        <Link
          href="/pengaduan/baru"
          className="btn-anim mt-1 flex shrink-0 items-center gap-2 rounded-full bg-action px-4 py-2 t-label text-on-action"
        >
          <Plus size={16} aria-hidden />
          Baru
        </Link>
      </header>
      </StaggerItem>

      {/* Saran & Kritik tidak punya halaman detail untuk dituju setelah kirim,
          jadi tanpa penanda ini pengirimnya kembali ke daftar tanpa tahu apakah
          masukannya benar-benar masuk. */}
      {terkirim === "1" && (
        <StaggerItem>
        <p role="status" className="rounded-md bg-raised p-4 t-body-sm border border-line">
          Masukanmu sudah terkirim. Terima kasih.
        </p>
        </StaggerItem>
      )}

      {daftar.length === 0 && anonim.length === 0 && masukan.length === 0 ? (
        <StaggerItem>
        <div className="flex flex-col gap-4">
          <EmptyState
            icon={MessageSquareWarning}
            title="Belum ada pengaduan"
            description="Kalau ada yang rusak atau mengganggu, laporkan dari sini."
          />
          <Link
            href="/pengaduan/baru"
            className="btn-anim flex min-h-12 items-center justify-center gap-2 rounded-lg bg-action px-5 t-label text-on-action"
          >
            <Plus size={18} aria-hidden />
            Buat Pengaduan Baru
          </Link>
        </div>
        </StaggerItem>
      ) : daftar.length > 0 && (
        <StaggerGroup as="ul" className="flex flex-col gap-3">
          {daftar.map((item) => (
            <StaggerItem as="li" key={item.id_complain}>
              <Link
                href={`/pengaduan/${item.id_complain}`}
                className="angkat garis-cahaya btn-anim flex items-start gap-3 rounded-lg border border-line bg-raised p-5 elev-1"
              >
                <TeksKartu className="min-w-0 flex-1">
                  <Baris className="flex flex-wrap items-center gap-2">
                    <span className="t-overline min-w-0 break-words text-fg-secondary">
                      {teksKategori(item)}
                    </span>
                    <StatusPengaduan status={item.status} />
                  </Baris>
                  <Baris>
                    <h2 className="t-h3 mt-1 truncate">{item.title}</h2>
                  </Baris>
                  {item.reported_at && (
                    <Baris>
                      <p className="t-caption mt-1 text-fg-secondary">{formatTanggal(item.reported_at)}</p>
                    </Baris>
                  )}
                </TeksKartu>
                <ChevronRight size={20} className="icon-flow mt-1 shrink-0 text-fg-secondary" aria-hidden />
              </Link>
            </StaggerItem>
          ))}
        </StaggerGroup>
      )}

      {anonim.length > 0 && (
        <StaggerGroup>
        <section>
          <StaggerItem>
          <h2 className="t-h3 mb-3">Masukan Anonim</h2>
          </StaggerItem>
          <StaggerGroup as="ul" className="flex flex-col gap-3">
            {anonim.map((m) => (
              <StaggerItem as="li" key={m.id} className="rounded-lg border border-line bg-raised p-5 elev-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="t-overline text-fg-secondary">Anonim · {m.jenis}</span>
                  <span className="t-overline min-w-0 break-words text-fg-secondary">· {teksKategori(m)}</span>
                  <StatusPengaduan status={m.status} />
                </div>
                <TeksKartu>
                  <Baris>
                    <h3 className="t-h3 mt-1 break-words">{m.judul}</h3>
                  </Baris>
                  <Baris>
                    <p className="t-body mt-1 whitespace-pre-line break-words">{m.isi}</p>
                  </Baris>
                  <Baris>
                    <p className="t-caption mt-1 text-fg-secondary">{formatBulan(m.periode)}</p>
                  </Baris>
                </TeksKartu>
                {m.response_note && (
                  <div className="mt-3 border-t border-line pt-3">
                    <h4 className="t-label">Tanggapan Pengelola</h4>
                    <p className="t-body mt-1 whitespace-pre-line break-words">{m.response_note}</p>
                    {m.responded_at && (
                      <p className="t-caption mt-1 text-fg-secondary">{formatTanggal(m.responded_at)}</p>
                    )}
                  </div>
                )}
                {STATUS_BISA_BATAL.includes(normalisasiStatus(m.status)) && (
                  <div className="mt-4">
                    <TombolBatalPengaduan id={m.id} aksi={batalkanMasukanAnonim} namaField="id" polos />
                  </div>
                )}
              </StaggerItem>
            ))}
          </StaggerGroup>
        </section>
        </StaggerGroup>
      )}

      {masukan.length > 0 && (
        <StaggerGroup>
        <section className="mb-24 lg:mb-0">
          <StaggerItem>
          <h2 className="t-h3 mb-3">Saran &amp; Kritik</h2>
          </StaggerItem>
          {/* Tidak bisa diklik: berbeda dari pengaduan, masukan tidak punya alur
              penanganan untuk dipantau — isinya sudah seluruhnya di kartu ini. */}
          <StaggerGroup as="ul" className="flex flex-col gap-3">
            {masukan.map((m) => (
              <StaggerItem as="li" key={m.id} className="rounded-lg border border-line bg-raised p-5 elev-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="t-overline text-fg-secondary">{m.jenis}</span>
                  <span className="t-overline text-fg-secondary">· {LABEL_KATEGORI[m.category]}</span>
                </div>
                <TeksKartu>
                  <Baris>
                    <p className="t-body mt-1 whitespace-pre-line">{m.isi}</p>
                  </Baris>
                  {m.tanggal && (
                    <Baris>
                      <p className="t-caption mt-1 text-fg-secondary">{formatTanggal(m.tanggal)}</p>
                    </Baris>
                  )}
                </TeksKartu>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </section>
        </StaggerGroup>
      )}
    </StaggerContainer>
    </main>
  );
}
