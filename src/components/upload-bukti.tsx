"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertCircle, Camera, CheckCircle2, ImageIcon, X } from "lucide-react";
import { kirimTanpaReset } from "@/lib/kirim-tanpa-reset";
import { unggahBukti, type UploadState } from "@/app/kamar/actions";
import { UploadCardShell } from "@/components/ui/file-upload-card";
import { FlowButton } from "@/components/ui/flow-button";
import { kompresGambar } from "@/lib/kompres-gambar";

function SubmitButton({ aktif, pending }: { aktif: boolean; pending: boolean }) {
  return (
    <FlowButton
      type="submit"
      disabled={!aktif || pending}
      className="btn-anim min-h-12 flex-1 rounded-md bg-action px-6 t-label text-on-action active:bg-action-pressed disabled:bg-sunken disabled:text-fg-disabled"
    >
      {pending ? "Mengirim…" : "Kirim Bukti"}
    </FlowButton>
  );
}

export default function UploadBukti({ invoiceSewaId }: { invoiceSewaId: number }) {
  const [state, action, mengirim] = useActionState<UploadState, FormData>(unggahBukti, {});
  const [pratinjau, setPratinjau] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Satu input saja, supaya FormData selalu berisi berkas yang benar-benar dipilih.
  // `capture` diatur lewat DOM tepat sebelum dialog dibuka, bukan lewat state.
  const bukaPemilih = (kamera: boolean) => {
    const input = fileRef.current;
    if (!input) return;
    if (kamera) input.setAttribute("capture", "environment");
    else input.removeAttribute("capture");
    input.click();
  };

  // Foto dikecilkan dulu, lalu ditulis balik ke input asli supaya yang
  // terkirim di FormData adalah versi kecilnya.
  const terima = async (asli: File | undefined) => {
    const input = fileRef.current;
    if (!asli || !input) return;
    const file = await kompresGambar(asli);
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    setPratinjau((lama) => {
      if (lama) URL.revokeObjectURL(lama);
      return URL.createObjectURL(file);
    });
  };

  const pilih = (e: React.ChangeEvent<HTMLInputElement>) => terima(e.target.files?.[0]);

  // Berkas hasil seret-lepas ditulis balik ke input asli lewat DataTransfer,
  // supaya tetap ikut FormData saat form disubmit.
  const jatuhkan = (files: File[]) => terima(files[0]);

  const batal = () => formRef.current?.reset();

  const buangPratinjau = () => {
    if (pratinjau) URL.revokeObjectURL(pratinjau);
    setPratinjau(null);
  };

  useEffect(() => {
    if (state.sukses) formRef.current?.reset();
  }, [state]);

  return (
    <section className="rounded-lg border border-line bg-raised p-5 elev-1">
      <h2 className="t-h3 mb-1">Unggah Bukti Bayar</h2>
      <p className="t-body-sm mb-4 text-fg-secondary">
        Foto struk atau tangkapan layar transfer. Foto dikecilkan otomatis.
      </p>

      {state.sukses && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-md bg-[#E6F0E6] p-4 t-body-sm text-success">
          <CheckCircle2 size={20} className="shrink-0" aria-hidden />
          {state.sukses}
        </p>
      )}
      {state.error && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-md bg-red-100 p-4 t-body-sm text-red-600">
          <AlertCircle size={20} className="shrink-0" aria-hidden />
          {state.error}
        </p>
      )}

      <form ref={formRef} action={action} onSubmit={kirimTanpaReset(action)} onReset={buangPratinjau}>
        <input type="hidden" name="invoice_sewa_id" value={invoiceSewaId} />

        <input
          ref={fileRef}
          type="file"
          name="bukti"
          accept="image/jpeg,image/png"
          onChange={pilih}
          className="sr-only"
          aria-label="Foto bukti pembayaran"
        />

        {pratinjau ? (
          <div className="relative">
            {/* Pratinjau lokal (blob URL) — next/image tidak berlaku di sini. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pratinjau}
              alt="Pratinjau bukti pembayaran"
              className="max-h-72 w-full rounded-md border border-line object-contain"
            />
            <button
              type="button"
              onClick={batal}
              aria-label="Hapus foto yang dipilih"
              className="btn-anim absolute right-2 top-2 flex size-12 items-center justify-center rounded-full bg-surface/90 text-fg"
            >
              <X size={20} aria-hidden />
            </button>
          </div>
        ) : (
          <UploadCardShell
            judul="Bukti pembayaran"
            deskripsi="Foto struk atau tangkapan layar transfer"
            petunjuk="JPG atau PNG. Foto dikecilkan otomatis."
            onDropFiles={jatuhkan}
          >
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => bukaPemilih(true)}
                className="btn-anim flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md border border-fg px-4 t-label"
              >
                <Camera size={20} className="icon-flow" aria-hidden />
                Kamera
              </button>
              <button
                type="button"
                onClick={() => bukaPemilih(false)}
                className="btn-anim flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md border border-fg px-4 t-label"
              >
                <ImageIcon size={20} className="icon-flow" aria-hidden />
                Galeri
              </button>
            </div>
          </UploadCardShell>
        )}

        {pratinjau && (
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={batal}
              className="btn-anim min-h-12 rounded-md border border-fg px-6 t-label"
            >
              Batal
            </button>
            <SubmitButton aktif={!!pratinjau} pending={mengirim} />
          </div>
        )}
      </form>
    </section>
  );
}
