"use client";

import { useActionState, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, Camera, ImageIcon, X } from "lucide-react";
import { kirimTanpaReset } from "@/lib/kirim-tanpa-reset";
import { kirimPengaduan, type PengaduanState } from "@/app/pengaduan/actions";
import {
  DESKRIPSI_JENIS,
  JENIS_MASUKAN,
  KATEGORI,
  KELOMPOK,
  LABEL_KATEGORI,
  SUBKATEGORI,
  beridentitas,
  jadiTiket,
  type JenisMasukan,
  type Kelompok,
} from "@/lib/kategori";
import KalimatAnonim from "@/components/kalimat-anonim";
import { FlowButton } from "@/components/ui/flow-button";
import { UploadCardShell } from "@/components/ui/file-upload-card";
import { kompresGambar } from "@/lib/kompres-gambar";

const MAKS_FOTO = 3;

const daftarSubkategori = (jenis: JenisMasukan, kelompok: Kelompok): readonly string[] =>
  jadiTiket(jenis) ? SUBKATEGORI[kelompok] : KATEGORI.map((k) => LABEL_KATEGORI[k]);

function Pilihan<T extends string>({
  judul,
  nama,
  opsi,
  nilai,
  onPilih,
}: {
  judul: string;
  nama: string;
  opsi: readonly T[];
  nilai: string;
  onPilih: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="t-label mb-3">{judul}</legend>
      <input type="hidden" name={nama} value={nilai} />
      <div className="flex flex-wrap gap-2">
        {opsi.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => onPilih(o)}
            aria-pressed={nilai === o}
            className={`btn-anim min-h-12 rounded-full border px-4 t-label ${
              nilai === o
                ? "border-action bg-action text-on-action"
                : "border-line bg-raised text-fg-secondary"
            }`}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function SubmitButton({ jenis, identitas, pending }: { jenis: JenisMasukan; identitas: boolean; pending: boolean }) {
  return (
    <FlowButton
      type="submit"
      disabled={pending}
      className="btn-anim min-h-12 w-full rounded-md bg-action px-6 t-label text-on-action active:bg-action-pressed disabled:bg-sunken disabled:text-fg-disabled"
    >
      {pending ? "Mengirim…" : identitas ? "Simpan Pengaduan" : `Kirim ${jenis}`}
    </FlowButton>
  );
}

export default function FormPengaduan() {
  const [state, action, mengirim] = useActionState<PengaduanState, FormData>(kirimPengaduan, {});
  const [jenis, setJenis] = useState<JenisMasukan>(JENIS_MASUKAN[0]);
  const [kelompok, setKelompok] = useState<Kelompok>("Fasilitas Umum");
  const [subkategori, setSubkategori] = useState(SUBKATEGORI["Fasilitas Umum"][0]);
  const identitas = beridentitas(jenis, kelompok, subkategori);

  // Pilihan pertama tidak pernah "Lainnya", jadi isian "Sebutkan lainnya" ikut terbuang.
  const gantiPilihan = (j: JenisMasukan, k: Kelompok) => {
    if (j === jenis && k === kelompok) return;
    setJenis(j);
    setKelompok(k);
    setSubkategori(daftarSubkategori(j, k)[0]);
  };

  const [pratinjau, setPratinjau] = useState<{ url: string; file: File }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const bukaPemilih = (kamera: boolean) => {
    const input = fileRef.current;
    if (!input) return;
    if (kamera) input.setAttribute("capture", "environment");
    else input.removeAttribute("capture");
    input.click();
  };

  const tambahBerkas = async (dipilih: File[]) => {
    if (dipilih.length === 0) return;
    const kecil = await Promise.all(dipilih.map((f) => kompresGambar(f)));
    setPratinjau((lama) =>
      [...lama, ...kecil.map((file) => ({ url: URL.createObjectURL(file), file }))].slice(0, MAKS_FOTO),
    );
  };

  const tambahFoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    tambahBerkas(Array.from(e.target.files ?? []));
    e.target.value = "";
  };

  const hapusFoto = (url: string) => {
    URL.revokeObjectURL(url);
    setPratinjau((lama) => lama.filter((p) => p.url !== url));
  };

  // Foto dikelola di state, jadi input file tidak ikut terkirim — kita
  // menyusun ulang FormData supaya isinya persis yang terlihat di pratinjau.
  const kirim = (formData: FormData) => {
    formData.delete("foto");
    // Foto yang sempat dipilih lalu pilihannya diganti ke anonim tidak ikut
    // terkirim: masukan anonim tidak menyimpan lampiran.
    if (identitas) for (const { file } of pratinjau) formData.append("foto", file);
    return action(formData);
  };

  return (
    <form action={kirim} onSubmit={kirimTanpaReset(kirim)} className="flex flex-col gap-6">
      <KalimatAnonim />

      {state.error && (
        <p role="alert" className="flex items-start gap-2 rounded-md bg-red-100 p-4 t-body-sm text-red-600">
          <AlertCircle size={20} className="shrink-0" aria-hidden />
          {state.error}
        </p>
      )}

      <fieldset>
        <legend className="t-label mb-3">Jenis masukan</legend>
        <input type="hidden" name="jenis" value={jenis} />
        <div className="flex flex-col gap-2">
          {JENIS_MASUKAN.map((j) => (
            <button
              key={j}
              type="button"
              onClick={() => gantiPilihan(j, j === jenis ? kelompok : "Fasilitas Umum")}
              aria-pressed={jenis === j}
              className={`btn-anim min-h-12 rounded-md border px-4 py-3 text-left ${
                jenis === j ? "border-action bg-raised" : "border-line bg-raised"
              }`}
            >
              <span className={`t-label block ${jenis === j ? "text-action" : ""}`}>{j}</span>
              <span className="t-caption text-fg-secondary">{DESKRIPSI_JENIS[j]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {jadiTiket(jenis) && (
        <Pilihan
          judul="Kategori"
          nama="kelompok"
          opsi={KELOMPOK}
          nilai={kelompok}
          onPilih={(k) => gantiPilihan(jenis, k)}
        />
      )}

      <div className="flex flex-col gap-3">
        <Pilihan
          judul={jadiTiket(jenis) ? "Subkategori" : "Terkait"}
          nama="subkategori"
          opsi={daftarSubkategori(jenis, kelompok)}
          nilai={subkategori}
          onPilih={setSubkategori}
        />
        <div aria-live="polite">
          <p className="t-label">{identitas ? "Nama dan kamar kamu disertakan" : "Anonim"}</p>
          {!identitas && (
            <p className="t-body-sm mt-1 text-fg-secondary">
              Jangan tulis nama atau nomor kamar. Sebutkan lokasi masalahnya, misalnya kamar mandi lantai 2.
            </p>
          )}
        </div>
      </div>

      {subkategori === "Lainnya" && (
        <div>
          <label htmlFor="kategori_lainnya" className="t-label mb-2 block">
            Sebutkan lainnya
          </label>
          <input
            id="kategori_lainnya"
            name="kategori_lainnya"
            required
            minLength={3}
            maxLength={100}
            className="min-h-12 w-full rounded-md border border-line bg-raised px-4 t-body focus:border-action"
          />
        </div>
      )}

      <div>
        <label htmlFor="title" className="t-label mb-2 block">
          Judul singkat
        </label>
        <input
          id="title"
          name="title"
          required
          minLength={3}
          maxLength={100}
          placeholder="Contoh: Lampu kamar mati"
          className="min-h-12 w-full rounded-md border border-line bg-raised px-4 t-body focus:border-action"
        />
      </div>

      <div>
        <label htmlFor="description" className="t-label mb-2 block">
          {jadiTiket(jenis) ? "Rincian kendala" : "Rincian masukan"}
        </label>
        <textarea
          id="description"
          name="description"
          required
          minLength={10}
          maxLength={2000}
          rows={5}
          placeholder="Ceritakan detailnya: sejak kapan, di bagian mana, seberapa mengganggu."
          className="w-full rounded-md border border-line bg-raised p-4 t-body focus:border-action"
        />
      </div>

      <div hidden={!identitas}>
        <p className="t-label mb-2">
          Foto bukti <span className="text-fg-secondary">(opsional, maks {MAKS_FOTO})</span>
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png"
          multiple
          onChange={tambahFoto}
          className="sr-only"
          aria-label="Foto bukti pengaduan"
        />

        {/* Item 6 — layout animation: grid foto reflow rapi saat foto ditambah/dihapus. */}
        <AnimatePresence>
          {pratinjau.length > 0 && (
            <motion.ul layout className="mb-3 grid grid-cols-3 gap-2">
              {pratinjau.map(({ url }) => (
                <motion.li
                  layout
                  key={url}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                  className="relative"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt="Pratinjau foto pengaduan"
                    className="aspect-square w-full rounded-md border border-line object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => hapusFoto(url)}
                    aria-label="Hapus foto ini"
                    className="btn-anim absolute -right-2 -top-2 flex size-9 items-center justify-center rounded-full bg-surface text-fg elev-2"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </motion.li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>

        {pratinjau.length < MAKS_FOTO && (
          <UploadCardShell
            judul="Foto bukti"
            deskripsi={`Ambil foto langsung atau pilih dari galeri (maks ${MAKS_FOTO})`}
            petunjuk="JPG atau PNG. Foto dikecilkan otomatis."
            onDropFiles={tambahBerkas}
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
      </div>

      <SubmitButton jenis={jenis} identitas={identitas} pending={mengirim} />
    </form>
  );
}
