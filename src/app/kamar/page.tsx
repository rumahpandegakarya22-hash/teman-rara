import Link from "next/link";
import { redirect } from "next/navigation";
import { BedDouble, ChevronRight, LogOut, ReceiptText, ShieldAlert, Sofa } from "lucide-react";
import DetailTagihan from "@/components/detail-tagihan";
import KalkulatorSewa from "@/components/kalkulator-sewa";
import KartuFeedbackRutin from "@/components/kartu-feedback-rutin";
import RiwayatPembayaranSoon from "@/components/riwayat-pembayaran-soon";
import SewaBerakhir from "@/components/sewa-berakhir";
import UploadBukti from "@/components/upload-bukti";
import { StaggerContainer, StaggerGroup, StaggerItem } from "@/components/ui/stagger";
import { Baris, TeksKartu } from "@/components/ui/teks-kartu";
import WifiCard from "@/components/wifi-card";
import { sudahIsiFeedbackBulanIni } from "@/lib/feedback-rutin";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { wajibMasuk } from "@/lib/guard";
import { ringkasPoin } from "@/lib/poin/penghuni";
import { getCicilanLain, getRiwayatBukti, getSesiPenghuni, getTagihanTerbaru, getTunggakanLama } from "@/lib/tenant";
import { hariIniWIB, selisihHari } from "@/lib/waktu";

export const dynamic = "force-dynamic";

// Kartu terakhir di tiap kolom memanjang sampai dasar kolom yang lebih tinggi, jadi dasar
// kartu Kalkulator dan kartu di kolom kanan sejajar. Dikelas literal agar terbaca Tailwind.
const RATA_BAWAH = "lg:self-stretch lg:[&>:last-child]:flex-1 lg:[&>:last-child>*]:h-full";

export default async function KamarPage() {
  await wajibMasuk("/kamar");

  const sesi = await getSesiPenghuni();
  if (sesi.status === "belum_klaim") redirect("/onboarding");
  if (sesi.status !== "aktif") return <SewaBerakhir />;
  const { penghuni } = sesi;

  const [tagihan, tunggakanLama, riwayat, sudahFeedback, cicilanLain, poin] = await Promise.all([
    getTagihanTerbaru(penghuni.id_penghuni),
    getTunggakanLama(penghuni.id_penghuni),
    getRiwayatBukti(penghuni.id_penghuni),
    sudahIsiFeedbackBulanIni(penghuni.id_penghuni),
    getCicilanLain(penghuni.id_penghuni),
    ringkasPoin(penghuni.id_penghuni),
  ]);

  // Tagihan belum lunas ditampilkan kalau jatuh tempo tinggal <= 7 hari (termasuk
  // yang sudah lewat). Cicilan memakai jatuh tempo cicilannya; tanpa jadwal, selalu tampil.
  const HARI_TAMPIL = 7;
  const jatuhTempo = tagihan?.jatuh_tempo_cicilan ?? tagihan?.periode_akhir;
  const sisaHari = jatuhTempo ? selisihHari(hariIniWIB(), jatuhTempo) : null;
  const tampilkanTagihan =
    tagihan != null &&
    tagihan.status !== "lunas" &&
    ((tagihan.status === "sebagian" && !tagihan.jatuh_tempo_cicilan) || (sisaHari != null && sisaHari <= HARI_TAMPIL));
  // Hanya diratakan saat kolom kanan berisi Feedback + WiFi: selisih tinggi kecil. Di keadaan lain
  // (tagihan tampil, feedback sudah diisi, WiFi belum ada) selisihnya besar dan kartu akan
  // melar dengan ruang kosong, jadi dibiarkan setinggi isinya.
  const rataBawah =
    !sudahFeedback &&
    Boolean(penghuni.wifi_ssid && penghuni.wifi_password) &&
    !tampilkanTagihan &&
    tunggakanLama.length === 0 &&
    cicilanLain.length === 0;
  const fasilitas = (penghuni.fasilitas ?? "")
    .split(/[\n,]/)
    .map((f) => f.trim())
    .filter(Boolean);

  return (
    <main className="px-4 pt-6">
    <StaggerContainer className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <StaggerGroup className="lg:col-span-2">
      <header>
        <StaggerItem>
          <p className="t-overline text-fg-secondary">Kamar {penghuni.no_kamar}</p>
        </StaggerItem>
        <StaggerItem>
          <h1 className="t-h1 mt-1">Halo, {penghuni.nama.split(" ")[0]}</h1>
        </StaggerItem>
      </header>
      </StaggerGroup>

      {/* Selebar dua kolom supaya tidak mengubah perataan tinggi kolom di bawah. */}
      {poin && (
        <StaggerItem className="order-1 lg:order-none lg:col-span-2">
          <Link
            href="/kamar/poin"
            className="angkat garis-cahaya btn-anim flex min-h-12 items-center gap-3 rounded-lg border border-line bg-raised p-5 elev-1"
          >
            <ShieldAlert size={20} className="shrink-0 text-action" aria-hidden />
            <span className="t-h3 flex-1">Poin Pelanggaran</span>
            <span className="t-h3 tabular-nums">{poin.total}</span>
            <ChevronRight size={20} className="icon-flow shrink-0 text-fg-secondary" aria-hidden />
          </Link>
        </StaggerItem>
      )}

      {/* Layar lebar: dua kolom yang tingginya tidak saling mengikat, jadi kartu di bawah
          "Sewa & Fasilitas" naik rapat. Di HP pembungkus ini lenyap (contents) dan urutan
          tampil mengikuti kelas order-*. */}
      <div className={`contents lg:flex lg:flex-col lg:gap-6 ${rataBawah ? RATA_BAWAH : ""}`}>
      <StaggerItem className="order-1">
      <section className="rounded-lg border border-line bg-raised p-5 elev-1">
        <TeksKartu>
        <Baris>
        <h2 className="t-h3 mb-4 flex items-center gap-2">
          <BedDouble size={20} className="text-action" aria-hidden />
          Sewa & Fasilitas
        </h2>
        </Baris>

        <Baris>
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
        </Baris>

        <Baris>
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
        </Baris>
        </TeksKartu>
      </section>
      </StaggerItem>

      <StaggerItem className="order-7">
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
      </div>

      <div className={`contents lg:flex lg:flex-col lg:gap-6 ${rataBawah ? RATA_BAWAH : ""}`}>
      {!sudahFeedback && (
        <StaggerItem className="order-2">
          <KartuFeedbackRutin />
        </StaggerItem>
      )}

      {penghuni.wifi_ssid && penghuni.wifi_password && (
        <StaggerItem className="order-3">
          <WifiCard ssid={penghuni.wifi_ssid} password={penghuni.wifi_password} />
        </StaggerItem>
      )}

      {tunggakanLama.length > 0 && (
        <StaggerItem className="order-4">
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

      {cicilanLain.length > 0 && (
        <StaggerItem className="order-5">
          <section className="rounded-lg border border-line bg-raised p-5 elev-1">
            <h2 className="t-h3 mb-2">Cicilan lain</h2>
            <ul className="flex flex-col gap-2">
              {cicilanLain.map((c) => (
                <li key={c.nomor} className="t-body-sm flex justify-between gap-3">
                  <span>
                    {c.nomor} · jatuh tempo {formatTanggal(c.jatuh_tempo!)}
                    <span className="t-caption block text-fg-secondary">
                      {formatRupiah(c.dibayar ?? 0)} sudah lunas · sisa {formatRupiah(c.sisa ?? 0)}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatRupiah(c.nominal ?? c.sisa ?? 0)}</span>
                </li>
              ))}
            </ul>
            <p className="t-caption mt-2 text-fg-secondary">Bayar ke pengelola.</p>
          </section>
        </StaggerItem>
      )}

      {/* Tagihan baru ditampilkan saat mendekati jatuh tempo (7 hari) atau sudah
          lewat. Di luar itu penghuni tidak perlu diingatkan. */}
      {tampilkanTagihan && tagihan && (
        <StaggerGroup className="order-6">
        <section aria-labelledby="judul-tagihan">
          <StaggerItem>
          <h2 id="judul-tagihan" className="t-h3 mb-3 flex items-center gap-2">
            <ReceiptText size={20} className="text-action" aria-hidden />
            Tagihan Sewa
          </h2>
          </StaggerItem>
          <StaggerGroup className="flex flex-col gap-4">
            <StaggerItem>
              <DetailTagihan tagihan={tagihan} />
            </StaggerItem>
            {tagihan.status !== "lunas" && (
              <StaggerItem>
                <UploadBukti invoiceSewaId={tagihan.id} />
              </StaggerItem>
            )}
          </StaggerGroup>
        </section>
        </StaggerGroup>
      )}
      </div>

      {/* Dua pintu masuk sebaris dengan tinggi sama. */}
      <div className="contents lg:col-span-2 lg:grid lg:grid-cols-2 lg:items-stretch lg:gap-6">
      <StaggerItem className="order-8">
        <RiwayatPembayaranSoon />
      </StaggerItem>

      <StaggerItem className="order-9">
        <Link
          href="/pengajuan/checkout"
          className="angkat garis-cahaya btn-anim flex h-full min-h-12 items-center gap-3 rounded-lg border border-line bg-raised p-5 elev-1"
        >
          <LogOut size={20} className="shrink-0 text-action" aria-hidden />
          <TeksKartu className="flex-1">
            <Baris className="t-h3">Pengajuan Checkout</Baris>
            <Baris className="t-caption text-fg-secondary">Ajukan rencana keluar dari kost</Baris>
          </TeksKartu>
          <ChevronRight size={20} className="icon-flow shrink-0 text-fg-secondary" aria-hidden />
        </Link>
      </StaggerItem>
      </div>

      {riwayat.length > 0 && (
        <StaggerGroup className="order-10 lg:col-span-2">
        <section>
          <StaggerItem>
          <h2 className="t-h3 mb-3">Riwayat Bukti Bayar</h2>
          </StaggerItem>
          <StaggerGroup as="ul" className="flex flex-col gap-2">
            {riwayat.map((b) => (
              <StaggerItem
                as="li"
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
