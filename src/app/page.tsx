import Link from "next/link";
import { ChevronRight, LogIn, Megaphone, ScrollText, UserPlus } from "lucide-react";
import AuthHeader from "@/components/auth-header";
import BackgroundBeranda from "@/components/background-beranda";
import BadgeBaru from "@/components/badge-baru";
import EmptyState from "@/components/empty-state";
import NotificationOptIn from "@/components/notification-opt-in";
import AkordionDokumen from "@/components/akordion-dokumen";
import PengaduanProgress from "@/components/pengaduan-progress";
import { FlowLink } from "@/components/ui/flow-button";
import { StaggerContainer, StaggerGroup, StaggerItem } from "@/components/ui/stagger";
import { Baris, TeksKartu } from "@/components/ui/teks-kartu";
import UpdateWatcher from "@/components/update-watcher";
import { getPengumuman } from "@/lib/board";
import { DOKUMEN_INTERNAL, DOKUMEN_UMUM } from "@/lib/dokumen";
import { cuplikan, formatTanggal, isBaru } from "@/lib/format";
import { getDaftarPengaduan } from "@/lib/request";
import { getSesiPenghuni } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export default async function PapanInformasiPage() {
  const sesi = await getSesiPenghuni();

  const login = sesi.status === "aktif";
  // Tidak dikirim ke browser sama sekali kalau bukan penghuni.
  const pengumuman = login ? await getPengumuman() : [];
  const [aduanTerakhir] = login ? await getDaftarPengaduan(sesi.penghuni.id_penghuni, 1) : [];

  return (
    <>
      <BackgroundBeranda />
      {/* Item 9 — hero-stagger: seksi beranda muncul beruntun saat mount. */}
      <main className="relative z-10 px-4 pt-4">
      <StaggerContainer className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
        <StaggerItem className="lg:col-span-2">
          <AuthHeader />
        </StaggerItem>
        {login && <UpdateWatcher />}

        <StaggerGroup className="lg:col-span-2">
          <header className="mb-8">
            <StaggerItem>
              <p className="t-overline text-fg-secondary">Kost Tiga Dara</p>
            </StaggerItem>
            <StaggerItem>
              <h1 className="t-h1 mt-1">Papan Informasi</h1>
            </StaggerItem>
            <StaggerItem>
              <p className="t-body-sm mt-2 text-fg-secondary">
                {login
                  ? "Pengumuman dan peraturan terbaru dari pengelola."
                  : "Masuk untuk membaca pengumuman lengkap. Peraturan umum bisa dibaca tanpa akun."}
              </p>
            </StaggerItem>
          </header>
        </StaggerGroup>

        {login && (
          <StaggerItem className="lg:col-span-2">
            <NotificationOptIn penghuniId={sesi.penghuni.id_penghuni} />
          </StaggerItem>
        )}

        {login && aduanTerakhir && (
          <StaggerItem className="lg:col-span-2">
            <PengaduanProgress aduan={aduanTerakhir} />
          </StaggerItem>
        )}

        {/* Calon penghuni: daftar tanpa perlu punya akun. */}
        {!login && (
          <StaggerItem className="lg:col-span-2">
            <Link
              href="/pendaftaran"
              className="angkat garis-cahaya btn-anim mb-8 flex items-center gap-3 rounded-lg border border-action bg-raised/80 p-5 elev-1"
            >
              <UserPlus size={24} className="shrink-0 text-action" aria-hidden />
              <TeksKartu className="flex-1">
                <Baris className="t-h3">Daftar Jadi Penghuni</Baris>
                <Baris className="t-caption text-fg-secondary">
                  Isi formulir pendaftaran, tanpa perlu membuat akun
                </Baris>
              </TeksKartu>
              <ChevronRight size={20} className="icon-flow shrink-0 text-fg-secondary" aria-hidden />
            </Link>
          </StaggerItem>
        )}

        <StaggerGroup>
        <section aria-labelledby="judul-pengumuman" className="mb-10">
          <StaggerItem>
          <h2 id="judul-pengumuman" className="t-h2 mb-4 flex items-center gap-2">
            <Megaphone size={20} className="text-action" aria-hidden />
            Pengumuman
          </h2>
          </StaggerItem>

          {!login ? (
            <StaggerItem>
              <div className="flex flex-col items-center gap-4 rounded-lg border border-line bg-raised/80 p-6 text-center elev-1">
                <p className="t-body-sm text-fg-secondary">Pengumuman hanya untuk penghuni Kost Tiga Dara.</p>
                <FlowLink
                  href={sesi.status === "belum_klaim" ? "/onboarding" : "/masuk"}
                  arrows="right"
                  className="btn-anim inline-flex min-h-12 items-center gap-2 rounded-md bg-action px-6 t-label text-on-action elev-2 active:bg-action-pressed"
                >
                  <LogIn size={20} className="icon-flow" aria-hidden />
                  Masuk untuk membaca
                </FlowLink>
              </div>
            </StaggerItem>
          ) : pengumuman.length === 0 ? (
            <StaggerItem>
              <EmptyState
                icon={Megaphone}
                title="Belum ada pengumuman"
                description="Pengumuman terbaru dari pengelola akan muncul di sini."
              />
            </StaggerItem>
          ) : (
            <StaggerGroup className="relative">
              <StaggerGroup as="ul" className="flex flex-col gap-3">
                {pengumuman.map((item) => (
                  <StaggerItem as="li" key={item.id}>
                    <Link
                      href={`/pengumuman/${item.id}`}
                      className="angkat garis-cahaya btn-anim flex items-start gap-3 rounded-lg border border-line bg-raised/80 p-5 elev-1"
                    >
                      <TeksKartu className="min-w-0 flex-1">
                        <Baris className="flex flex-wrap items-center gap-2">
                          <h3 className="t-h3">{item.title}</h3>
                          {isBaru(item.published_at) && <BadgeBaru />}
                        </Baris>
                        {/* Textbox pengumuman opacity 80%. */}
                        <Baris>
                          <p className="t-body-sm mt-1 text-fg-secondary opacity-80">{cuplikan(item.content)}</p>
                        </Baris>
                        <Baris>
                          <p className="t-caption mt-2 text-fg-secondary">{formatTanggal(item.published_at)}</p>
                        </Baris>
                      </TeksKartu>
                      <ChevronRight size={20} className="icon-flow mt-1 shrink-0 text-fg-secondary" aria-hidden />
                    </Link>
                  </StaggerItem>
                ))}
              </StaggerGroup>
            </StaggerGroup>
          )}
        </section>
        </StaggerGroup>

        <StaggerGroup>
        <section aria-labelledby="judul-peraturan">
          <StaggerItem>
          <h2 id="judul-peraturan" className="t-h2 mb-4 flex items-center gap-2">
            <ScrollText size={20} className="text-action" aria-hidden />
            Peraturan Kost
          </h2>

          <p className="t-body-sm mb-3 text-fg-secondary">
            {login
              ? "Ketuk untuk membuka dokumen."
              : "Versi umum. Masuk untuk membaca peraturan dan panduan lengkap penghuni."}
          </p>
          </StaggerItem>
          <AkordionDokumen dokumen={login ? DOKUMEN_INTERNAL : DOKUMEN_UMUM} internal={login} />
        </section>
        </StaggerGroup>
      </StaggerContainer>
      </main>
    </>
  );
}
