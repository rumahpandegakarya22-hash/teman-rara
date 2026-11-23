import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftRight, BedDouble, ChevronRight, LogOut, ReceiptText, Sofa } from "lucide-react";
import DetailTagihan from "@/components/detail-tagihan";
import KalkulatorSewa from "@/components/kalkulator-sewa";
import KartuFeedbackRutin from "@/components/kartu-feedback-rutin";
import RiwayatPembayaranSoon from "@/components/riwayat-pembayaran-soon";
import SewaBerakhir from "@/components/sewa-berakhir";
import UploadBukti from "@/components/upload-bukti";
import { StaggerContainer, StaggerItem } from "@/components/ui/stagger";
import WifiCard from "@/components/wifi-card";
import { sudahIsiFeedbackBulanIni } from "@/lib/feedback-rutin";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { wajibMasuk } from "@/lib/guard";
import { PINDAH_KAMAR_AKTIF } from "@/lib/pengajuan";
import { getRiwayatBukti, getSesiPenghuni, getTagihanTerbaru, getTunggakanLama } from "@/lib/tenant";
import { hariIniWIB, selisihHari } from "@/lib/waktu";

export const dynamic = "force-dynamic";

export default async function KamarPage() {
  await wajibMasuk("/kamar");

  const sesi = await getSesiPenghuni();
  if (sesi.status === "belum_klaim") redirect("/onboarding");
  if (sesi.status !== "aktif") return <SewaBerakhir />;
  const { penghuni } = sesi;

  const [tagihan, tunggakanLama, riwayat, sudahFeedback] = await Promise.all([
    getTagihanTerbaru(penghuni.id_penghuni),
    getTunggakanLama(penghuni.id_penghuni),
    getRiwayatBukti(penghuni.id_penghuni),
    sudahIsiFeedbackBulanIni(penghuni.id_penghuni),
  ]);

  // Tagihan hanya ditampilkan kalau belum lunas DAN jatuh tempo tinggal
  // <= 7 hari (termasuk yang sudah lewat).
  const HARI_TAMPIL = 7;
  const sisaHari = tagihan?.periode_akhir ? selisihHari(hariIniWIB(), tagihan.periode_akhir) : null;
  const tampilkanTagihan =
    tagihan != null && tagihan.status !== "lunas" && sisaHari != null && sisaHari <= HARI_TAMPIL;
  const fasilitas = (penghuni.fasilitas ?? "")
    .split(/[\n,]/)
    .map((f) => f.trim())
    .filter(Boolean);

  return (
    <main className="px-4 pt-6">
    <StaggerContainer className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <StaggerItem className="lg:col-span-2">
      <header>
        <p className="t-overline text-fg-secondary">Kamar {penghuni.no_kamar}</p>
        <h1 className="t-h1 mt-1">Halo, {penghuni.nama.split(" ")[0]}</h1>
      </header>
      </StaggerItem>

      <StaggerItem>
      <section className="rounded-lg border border-line bg-raised p-5 elev-1">
        <h2 className="t-h3 mb-4 flex items-center gap-2">
          <BedDouble size={20} className="text-action" aria-hidden />
          Sewa & Fasilitas
        </h2>

        {/* Nominal align-right, label di atasnya. */}
        <div className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="t-caption text-fg-secondary">Harga sewa</p>
              {penghuni.tipe_kamar && (
                <p className="t-caption text-fg-secondary">Tipe {penghuni.tipe_kamar}</p>
              )}
            </div>
            <p className="t-h3 tabular-nums text-right">
              {formatRupiah(penghuni.harga_bulan ?? 0)}
              <span className="t-body-sm text-fg-secondary"> /bln</span>
            </p>
          </div>

          {tagihan && (tagihan.tambahan_listrik ?? 0) > 0 && (
            <div className="flex items-end justify-between gap-3 border-t border-line pt-3">
              <p className="t-caption text-fg-secondary">Biaya listrik tambahan</p>
              <p className="t-h3 tabular-nums text-right">
                {formatRupiah(tagihan.tambahan_listrik ?? 0)}
                <span className="t-body-sm text-fg-secondary"> /bln</span>
              </p>
            </div>
          )}
        </div>

        {fasilitas.length > 0 && (
          <div className="mt-4 border-t border-line pt-4">
            <p className="t-label mb-3">Fasilitas</p>
            {/* Dua kolom. */}
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2">
              {fasilitas.map((f) => (
                <li key={f} className="t-body-sm flex items-start gap-2">
                  <Sofa size={16} className="mt-0.5 shrink-0 text-fg-secondary" aria-hidden />
                  {f}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      </StaggerItem>

      {!sudahFeedback && (
        <StaggerItem>
          <KartuFeedbackRutin />
        </StaggerItem>
      )}

      {penghuni.wifi_ssid && penghuni.wifi_password && (
        <StaggerItem>
          <WifiCard ssid={penghuni.wifi_ssid} password={penghuni.wifi_password} />
        </StaggerItem>
      )}

      {tunggakanLama.length > 0 && (
        <StaggerItem>
          <section role="alert" className="rounded-lg border border-line bg-raised p-5 elev-1">
            <h2 className="t-h3 mb-2 text-danger">Tagihan sebelumnya belum lunas</h2>
            <ul className="flex flex-col gap-1">
              {tunggakanLama.map((t) => (
                <li key={t.id} className="t-body-sm flex justify-between gap-3">
                  <span>
                    {t.no_inv} · jatuh tempo {formatTanggal(t.periode_akhir)}
                  </span>
                  <span className="tabular-nums">{formatRupiah(t.sisa)}</span>
                </li>
              ))}
            </ul>
            <p className="t-caption mt-2 text-fg-secondary">Hubungi pengelola untuk pelunasan.</p>
          </section>
        </StaggerItem>
      )}

      {/* Tagihan baru ditampilkan saat mendekati jatuh tempo (7 hari) atau sudah
          lewat. Di luar itu penghuni tidak perlu diingatkan. */}
      {tampilkanTagihan && tagihan && (
        <StaggerItem>
        <section aria-labelledby="judul-tagihan">
          <h2 id="judul-tagihan" className="t-h3 mb-3 flex items-center gap-2">
            <ReceiptText size={20} className="text-action" aria-hidden />
            Tagihan Sewa
          </h2>
          <div className="flex flex-col gap-4">
            <DetailTagihan tagihan={tagihan} />
            {tagihan.status !== "lunas" && <UploadBukti invoiceSewaId={tagihan.id} />}
          </div>
        </section>
        </StaggerItem>
      )}

      <StaggerItem>
      <KalkulatorSewa
        tarif={{
          harga_3bulan: penghuni.harga_3bulan,
          harga_6bulan: penghuni.harga_6bulan,
          harga_9bulan: penghuni.harga_9bulan,
          harga_tahun: penghuni.harga_tahun,
        }}
        tipeKamar={penghuni.tipe_kamar}
        listrikPerBulan={tagihan?.tambahan_listrik ?? 0}
        mulaiDari={tagihan?.periode_akhir ?? null}
      />
      </StaggerItem>

      <StaggerItem>
        <RiwayatPembayaranSoon />
      </StaggerItem>

      <StaggerItem>
      <section aria-labelledby="judul-pengajuan">
        <h2 id="judul-pengajuan" className="t-h3 mb-3">Pengajuan</h2>
        <div className="flex flex-col gap-3">
          <Link
            href="/pengajuan/checkout"
            className="btn-anim flex min-h-12 items-center gap-3 rounded-lg border border-line bg-raised p-5 elev-1"
          >
            <LogOut size={20} className="shrink-0 text-action" aria-hidden />
            <span className="flex-1">
              <span className="t-body block font-medium">Pengajuan Checkout</span>
              <span className="t-caption text-fg-secondary">Ajukan rencana keluar dari kost</span>
            </span>
            <ChevronRight size={20} className="icon-flow shrink-0 text-fg-secondary" aria-hidden />
          </Link>
          {PINDAH_KAMAR_AKTIF && (
          <Link
            href="/pengajuan/pindah"
            className="btn-anim flex min-h-12 items-center gap-3 rounded-lg border border-line bg-raised p-5 elev-1"
          >
            <ArrowLeftRight size={20} className="shrink-0 text-action" aria-hidden />
            <span className="flex-1">
              <span className="t-body block font-medium">Pindah Kamar</span>
              <span className="t-caption text-fg-secondary">Ajukan pindah ke kamar kosong lain</span>
            </span>
            <ChevronRight size={20} className="icon-flow shrink-0 text-fg-secondary" aria-hidden />
          </Link>
          )}
        </div>
      </section>
      </StaggerItem>

      {riwayat.length > 0 && (
        <StaggerItem>
        <section>
          <h2 className="t-h3 mb-3">Riwayat Bukti Bayar</h2>
          <ul className="flex flex-col gap-2">
            {riwayat.map((b) => (
              <li
                key={b.id}
                className="flex items-center justify-between gap-3 rounded-md border border-line bg-raised p-4"
              >
                <div className="min-w-0">
                  <p className="t-body-sm font-medium">{formatTanggal(b.created_at)}</p>
                  <p className="t-caption text-fg-secondary">
                    {b.verified_at
                      ? "Terverifikasi pengelola"
                      : b.rejected_at
                        ? "Ditolak pengelola"
                        : "Menunggu verifikasi"}
                  </p>
                  {/* Alasan penolakan ditampilkan penuh: tanpa itu penghuni tidak
                      tahu apa yang harus diperbaiki saat mengunggah ulang. */}
                  {b.rejected_at && b.rejected_reason && (
                    <p className="t-caption mt-1 text-danger">{b.rejected_reason}</p>
                  )}
                </div>
                <a href={b.file_url} target="_blank" rel="noreferrer" className="btn-anim t-label text-action">
                  Lihat
                </a>
              </li>
            ))}
          </ul>
        </section>
        </StaggerItem>
      )}
    </StaggerContainer>
    </main>
  );
}
