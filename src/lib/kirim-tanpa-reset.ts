import { startTransition, type FormEvent } from "react";

/**
 * React 19 mengosongkan form sesudah form action selesai, termasuk saat server menolak.
 * Kirim lewat onSubmit supaya isian dan berkas tetap ada. Status "mengirim" harus
 * diambil dari useActionState; useFormStatus tidak terisi lewat jalur ini.
 */
export function kirimTanpaReset(kirim: (data: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => kirim(data));
  };
}
