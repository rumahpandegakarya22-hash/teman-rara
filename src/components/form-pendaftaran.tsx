"use client";

import { startTransition as startKirim, useActionState, useRef, useState, useTransition } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cekKetersediaan, kirimPendaftaran, type KamarOpsi, type PendaftaranState } from "@/app/pendaftaran/actions";
import { FileUploadCard } from "@/components/ui/file-upload-card";
import { FlowButton } from "@/components/ui/flow-button";
import { GlassDateField } from "@/components/ui/glass-calendar";
import { OriginSelect } from "@/components/ui/origin-select";
import { ProgressIndicator } from "@/components/ui/progress-indicator";
import Turnstile from "@/components/ui/turnstile";
import { POLA_NAMA, POLA_NOPOL, propsEmail, propsHp, saringNama, saringNopol, saringSaatDiketik } from "@/lib/isian";
import { hariIniWIB } from "@/lib/waktu";

const LANGKAH = ["Ketersediaan", "Biodata", "Dokumen"];

function SubmitButton({ pending, terkunci }: { pending: boolean; terkunci?: boolean }) {
  return (
    <FlowButton
      type="submit"
      disabled={pending || terkunci}
      className="btn-anim min-h-12 w-full rounded-md bg-action px-6 t-label text-on-action active:bg-action-pressed disabled:bg-sunken disabled:text-fg-disabled"
    >
      {pending ? "Mengirim…" : "Kirim Pendaftaran"}
    </FlowButton>
  );
}

function Teks({
  nama,
  label,
  wajib,
  opsional,
  tipe = "text",
  bantuan,
  ...rest
}: {
  nama: string;
  label: string;
  wajib?: boolean;
  // Tanda "(opsional)" sekarang opt-in, bukan turunan dari `!wajib`. Hanya
  // Kontak Darurat 2 yang menandainya; field lain tanpa tanda meski tak wajib.
  opsional?: boolean;
  tipe?: string;
  bantuan?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={nama} className="t-label mb-2 block">
        {label} {opsional && <span className="text-fg-secondary">(opsional)</span>}
      </label>
      <input
        id={nama}
        name={nama}
        type={tipe}
        required={wajib}
        className="min-h-12 w-full rounded-md border border-line bg-raised px-4 t-body focus:border-action"
        {...rest}
      />
      {bantuan && <p className="t-caption mt-1 text-fg-secondary">{bantuan}</p>}
    </div>
  );
}

function Seksi({ judul, children }: { judul: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-line bg-raised/60 p-5">
      <legend className="t-h3 px-1">{judul}</legend>
      <div className="mt-3 flex flex-col gap-5">{children}</div>
    </fieldset>
  );
}

function TombolLangkah({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <FlowButton
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="btn-anim min-h-12 w-full rounded-md bg-action px-6 t-label text-on-action active:bg-action-pressed disabled:bg-sunken disabled:text-fg-disabled"
    >
      {label}
    </FlowButton>
  );
}

export default function FormPendaftaran({
  tipeKamar,
  kontrak,
  captcha,
}: {
  tipeKamar: string[];
  kontrak: boolean;
  captcha: string | null;
}) {
  const [state, action, mengirim] = useActionState<PendaftaranState, FormData>(kirimPendaftaran, {});
  const formRef = useRef<HTMLFormElement>(null);
  const biodataRef = useRef<HTMLDivElement>(null);
  const [pekerjaan, setPekerjaan] = useState("Mahasiswi");
  // Dulu uncontrolled (`defaultValue="1"`); OriginSelect controlled, jadi
  // nilainya dipegang state dengan default yang sama.
  const [jumlahGadget, setJumlahGadget] = useState("1");
  const [setujuKontrak, setSetujuKontrak] = useState(false);
  const [tokenCaptcha, setTokenCaptcha] = useState("");
  // Tiap balasan server menghanguskan token, jadi widget dipasang ulang.
  const [balasan, setBalasan] = useState({ state, ke: 0 });
  if (balasan.state !== state) setBalasan({ state, ke: balasan.ke + 1 });

  // Langkah 0 — Ketersediaan: tanggal + tipe kamar dulu, baru kamar spesifik.
  const [langkah, setLangkah] = useState(0);
  const [rencanaMasuk, setRencanaMasuk] = useState("");
  const [tipeDipilih, setTipeDipilih] = useState(tipeKamar[0] ?? "");
  const [noKamar, setNoKamar] = useState("");
  const [kamarTersedia, setKamarTersedia] = useState<KamarOpsi[]>([]);
  const [sudahCek, setSudahCek] = useState(false);
  const [errorCek, setErrorCek] = useState("");
  const [pendingCek, startCek] = useTransition();

  function handleCekKetersediaan() {
    if (!rencanaMasuk || !tipeDipilih) {
      setErrorCek("Isi tanggal dan tipe kamar dulu.");
      return;
    }
    startCek(async () => {
      const hasil = await cekKetersediaan(rencanaMasuk, tipeDipilih);
      setErrorCek(hasil.error ?? "");
      setKamarTersedia(hasil.kamar);
      setNoKamar("");
      setSudahCek(true);
    });
  }

  function lanjutKeBiodata() {
    if (!noKamar) return;
    setLangkah(1);
  }

  function lanjutKeDokumen() {
    // `form.reportValidity()` memvalidasi SELURUH form — termasuk input dokumen
    // milik langkah 3 yang belum diisi. `display:none` tidak membebaskan elemen
    // dari constraint validation, jadi pemeriksaan itu selalu gagal dan tombol
    // ini tidak pernah bisa maju. Karena itu validasinya dibatasi ke kontrol di
    // dalam langkah Biodata saja.
    const kontrol = Array.from(
      biodataRef.current?.querySelectorAll('input, select, textarea') ?? [],
    ) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
    for (const el of kontrol) {
      if (!el.checkValidity()) {
        el.reportValidity();
        return;
      }
    }
    setLangkah(2);
  }

  return (
    <form
      ref={formRef}
      action={action}
      // React 19 mengosongkan form sesudah action selesai, termasuk saat server menolak.
      // Mengirim sendiri lewat onSubmit membuat isian dan berkas tetap ada.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startKirim(() => action(data));
      }}
      className="flex flex-col gap-6"
    >
      <ProgressIndicator steps={LANGKAH} currentIndex={langkah} />

      {state.error && (
        <p role="alert" className="flex items-start gap-2 rounded-md bg-red-100 p-4 t-body-sm text-red-600">
          <AlertCircle size={20} className="shrink-0" aria-hidden />
          {state.error}
        </p>
      )}

      {/* Nilai final dikirim lewat hidden input supaya tetap ikut FormData
          walau seksi tampilannya sudah pindah ke langkah lain. */}
      <input type="hidden" name="rencana_masuk" value={rencanaMasuk} />
      <input type="hidden" name="no_kamar" value={noKamar} />

      <div className={langkah === 0 ? "flex flex-col gap-5" : "hidden"}>
        <Seksi judul="Rencana Masuk">
          <div>
            <label htmlFor="tanggal_cek" className="t-label mb-2 block">
              Rencana tanggal masuk
            </label>
            <GlassDateField
              id="tanggal_cek"
              min={hariIniWIB()}
              value={rencanaMasuk}
              onChange={(v) => {
                setRencanaMasuk(v);
                setSudahCek(false);
              }}
            />
          </div>

          <div>
            <label htmlFor="tipe_cek" className="t-label mb-2 block">
              Tipe kamar
            </label>
            <OriginSelect
              id="tipe_cek"
              ariaLabel="Tipe kamar"
              value={tipeDipilih}
              onChange={(v) => {
                setTipeDipilih(v);
                setSudahCek(false);
              }}
              options={tipeKamar.map((t) => ({ value: t, label: t }))}
            />
          </div>

          <TombolLangkah
            label={pendingCek ? "Mengecek…" : "Cek Ketersediaan"}
            onClick={handleCekKetersediaan}
            disabled={pendingCek || !rencanaMasuk || !tipeDipilih}
          />

          {errorCek && (
            <p role="alert" className="flex items-start gap-2 rounded-md bg-red-100 p-4 t-body-sm text-red-600">
              <AlertCircle size={20} className="shrink-0" aria-hidden />
              {errorCek}
            </p>
          )}

          {sudahCek && !errorCek && (
            <div>
              {kamarTersedia.length === 0 ? (
                <p className="t-body-sm text-fg-secondary">
                  Tidak ada kamar tipe ini yang tersedia pada tanggal itu. Coba tanggal atau tipe lain.
                </p>
              ) : (
                <>
                  <p className="t-label mb-2">Pilih kamar</p>
                  <div className="grid grid-cols-3 gap-2">
                    {kamarTersedia.map((k) => {
                      const aktif = String(k.no_kamar) === noKamar;
                      return (
                        <button
                          key={k.no_kamar}
                          type="button"
                          onClick={() => setNoKamar(String(k.no_kamar))}
                          className={`btn-anim flex min-h-12 flex-col items-center justify-center rounded-md border p-2 t-body-sm ${
                            aktif
                              ? "border-action bg-action text-on-action"
                              : "border-line bg-raised text-fg"
                          }`}
                        >
                          <span className="font-semibold">{k.no_kamar}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </Seksi>

        <TombolLangkah label="Lanjut ke Biodata" onClick={lanjutKeBiodata} disabled={!noKamar} />
      </div>

      <div ref={biodataRef} className={langkah === 1 ? "flex flex-col gap-5" : "hidden"}>
        {noKamar && rencanaMasuk && (
          <p className="flex items-center gap-2 rounded-md border border-line bg-raised p-4 t-body-sm">
            <CheckCircle2 size={18} className="shrink-0 text-success" aria-hidden />
            Kamar {noKamar} · masuk {rencanaMasuk}
          </p>
        )}

        <Seksi judul="Data Diri">
          <Teks nama="nama_lengkap" label="Nama lengkap" wajib autoComplete="name" minLength={2} pattern={POLA_NAMA} title="Tanpa angka" maxLength={100} {...saringSaatDiketik(saringNama)} />
          <Teks nama="nama_panggilan" label="Nama panggilan" wajib pattern={POLA_NAMA} title="Tanpa angka" maxLength={50} {...saringSaatDiketik(saringNama)} />
          <Teks nama="email" label="Email" wajib autoComplete="email" placeholder="nama@gmail.com" {...propsEmail} />
          <Teks
            nama="no_hp"
            label="Nomor HP"
            wajib
            autoComplete="tel"
            {...propsHp}
            placeholder="08xxxxxxxxxx"
            bantuan="Boleh ditulis 08xx, otomatis disimpan sebagai 62xx."
          />
          <Teks nama="asal_daerah" label="Asal daerah" wajib minLength={2} pattern={POLA_NAMA} title="Tanpa angka" maxLength={100} {...saringSaatDiketik(saringNama)} />
          <Teks nama="tempat_lahir" label="Tempat lahir" wajib minLength={2} pattern={POLA_NAMA} title="Tanpa angka" maxLength={100} {...saringSaatDiketik(saringNama)} />
          <Teks nama="tanggal_lahir" label="Tanggal lahir" wajib tipe="date" min="1900-01-01" max={hariIniWIB()} />

          <div>
            <label htmlFor="pekerjaan" className="t-label mb-2 block">
              Pekerjaan
            </label>
            <OriginSelect
              id="pekerjaan"
              name="pekerjaan"
              ariaLabel="Pekerjaan"
              required
              value={pekerjaan}
              onChange={setPekerjaan}
              options={[
                { value: "Mahasiswi", label: "Mahasiswi" },
                { value: "Karyawati", label: "Karyawati" },
              ]}
            />
          </div>

          <Teks
            nama="program_studi"
            label="Program studi"
            maxLength={100}
            wajib={pekerjaan === "Mahasiswi"}
            placeholder={pekerjaan === "Mahasiswi" ? "" : "-"}
            bantuan={pekerjaan === "Mahasiswi" ? undefined : "Isi tanda - kalau bukan mahasiswi."}
          />
          <Teks
            nama="institusi"
            label="Institusi"
            wajib
            minLength={2}
            maxLength={150}
            bantuan="Nama kampus atau perusahaan tempat bekerja."
          />
        </Seksi>

        <Seksi judul="Kontak Darurat 1">
          <Teks nama="darurat1_nama" label="Nama" wajib minLength={2} pattern={POLA_NAMA} title="Tanpa angka" maxLength={100} {...saringSaatDiketik(saringNama)} />
          <Teks nama="darurat1_nomor" label="Nomor HP" wajib {...propsHp} />
          <Teks nama="darurat1_relasi" label="Relasi" wajib placeholder="Ibu, Ayah, Kakak…" minLength={2} pattern={POLA_NAMA} title="Tanpa angka" maxLength={50} {...saringSaatDiketik(saringNama)} />
        </Seksi>

        <Seksi judul="Kontak Darurat 2">
          <Teks nama="darurat2_nama" label="Nama" opsional pattern={POLA_NAMA} title="Tanpa angka" maxLength={100} {...saringSaatDiketik(saringNama)} />
          <Teks nama="darurat2_nomor" label="Nomor HP" opsional {...propsHp} />
          <Teks nama="darurat2_relasi" label="Relasi" opsional pattern={POLA_NAMA} title="Tanpa angka" maxLength={50} {...saringSaatDiketik(saringNama)} />
        </Seksi>

        <Seksi judul="Barang Bawaan">
          <div>
            <label htmlFor="jumlah_gadget" className="t-label mb-2 block">
              Jumlah total gadget
            </label>
            <OriginSelect
              id="jumlah_gadget"
              name="jumlah_gadget"
              ariaLabel="Jumlah total gadget"
              required
              value={jumlahGadget}
              onChange={setJumlahGadget}
              options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))}
            />
          </div>
          <div>
            <label htmlFor="barang_elektronik" className="t-label mb-2 block">
              Barang elektronik tambahan
            </label>
            <textarea
              id="barang_elektronik"
              name="barang_elektronik"
              required
              rows={3}
              maxLength={500}
              placeholder="Selain kipas angin, HP, laptop, tablet/iPad, rice cooker. Tulis '-' bila tidak ada."
              className="w-full rounded-md border border-line bg-raised p-4 t-body focus:border-action"
            />
          </div>
          <Teks
            nama="nopol"
            label="Nopol kendaraan"
            wajib
            maxLength={20}
            pattern={POLA_NOPOL}
            title="Contoh: B 1234 XYZ, atau tanda - bila tidak ada"
            autoCapitalize="characters"
            {...saringSaatDiketik(saringNopol)}
            placeholder="B 1234 XYZ"
            bantuan="Tulis - bila tidak membawa kendaraan pribadi."
          />
          <Teks
            nama="nama_kendaraan"
            label="Nama kendaraan"
            maxLength={60}
            placeholder="Honda Beat Hitam"
            bantuan="Merek, tipe, dan warna. Kosongkan bila tidak membawa kendaraan."
          />
        </Seksi>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setLangkah(0)}
            className="btn-anim min-h-12 flex-1 rounded-md border border-line px-6 t-label text-fg"
          >
            Kembali
          </button>
          <div className="flex-[2]">
            <TombolLangkah label="Lanjut ke Dokumen" onClick={lanjutKeDokumen} />
          </div>
        </div>
      </div>

      <div className={langkah === 2 ? "flex flex-col gap-5" : "hidden"}>
        <Seksi judul="Dokumen">
          <div>
            <label htmlFor="scan_identitas" className="t-label mb-2 block">
              Scan KTP
            </label>
            <FileUploadCard
              id="scan_identitas"
              name="scan_identitas"
              required
              accept="image/jpeg,image/png,application/pdf"
              judul="Scan KTP"
              deskripsi="Hanya KTP, KTM tidak diterima"
              petunjuk="JPG, PNG, atau PDF. Maksimal 2 MB (foto dikecilkan otomatis)."
            />
          </div>
          <div>
            <label htmlFor="scan_bukti_dp" className="t-label mb-2 block">
              Scan bukti pembayaran DP
            </label>
            <FileUploadCard
              id="scan_bukti_dp"
              name="scan_bukti_dp"
              required
              accept="image/jpeg,image/png,application/pdf"
              judul="Scan bukti pembayaran DP"
              deskripsi="Bukti transfer uang muka"
              petunjuk="JPG, PNG, atau PDF. Maksimal 2 MB (foto dikecilkan otomatis)."
            />
          </div>
        </Seksi>

        {kontrak && (
          <Seksi judul="Kontrak Sewa">
            <p className="t-body-sm text-fg-secondary">
              Baca kontrak berikut. Tanda tangan basah dilakukan setelah pengelola memverifikasi pendaftaranmu.
            </p>
            <iframe
              src="/api/kontrak"
              title="Kontrak sewa"
              className="h-96 w-full rounded-md border border-line bg-raised"
            />
            <a
              href="/api/kontrak"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-anim t-label inline-flex min-h-12 items-center text-action underline"
            >
              Buka kontrak di tab baru
            </a>
            <label className="flex min-h-12 items-start gap-3 t-body-sm">
              <input
                type="checkbox"
                name="setuju_kontrak"
                checked={setujuKontrak}
                onChange={(e) => setSetujuKontrak(e.target.checked)}
                className="mt-1 size-5 shrink-0"
              />
              Saya sudah membaca dan menyetujui isi kontrak sewa ini.
            </label>
          </Seksi>
        )}

        {captcha && langkah === 2 && <Turnstile key={balasan.ke} siteKey={captcha} onToken={setTokenCaptcha} />}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setLangkah(1)}
            className="btn-anim min-h-12 flex-1 rounded-md border border-line px-6 t-label text-fg"
          >
            Kembali
          </button>
          <div className="flex-[2]">
            <SubmitButton pending={mengirim} terkunci={(kontrak && !setujuKontrak) || (!!captcha && !tokenCaptcha)} />
          </div>
        </div>
      </div>
    </form>
  );
}
