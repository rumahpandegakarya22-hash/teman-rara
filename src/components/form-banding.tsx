"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ajukanBanding, type BandingState } from "@/app/kamar/poin/actions";

// Tetap terpasang sesudah status jadi "diproses" supaya pesan sukses terbaca dan fokus tidak hilang.
export default function FormBanding({ id, bisa }: { id: number; bisa: boolean }) {
  const [state, action, pending] = useActionState<BandingState, FormData>(ajukanBanding, {});
  const [buka, setBuka] = useState(false);
  // Dikendalikan state: React mengosongkan form sesudah action, termasuk saat gagal.
  const [alasan, setAlasan] = useState("");

  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state.sukses) statusRef.current?.focus();
  }, [state.sukses]);

  return (
    <>
      {/* Selalu ada di DOM: pembaca layar hanya mengumumkan perubahan pada live region yang sudah terpasang. */}
      <p ref={statusRef} role="status" tabIndex={-1} className="t-body-sm text-success not-empty:mt-3">
        {state.sukses ? "Banding terkirim." : ""}
      </p>

      {bisa && !state.sukses && !buka && (
        <button type="button" onClick={() => setBuka(true)} className="btn-anim mt-3 min-h-12 rounded-md border border-fg px-6 t-label">
          Ajukan banding
        </button>
      )}

      {bisa && !state.sukses && buka && (
        <form action={action} className="mt-3">
          <input type="hidden" name="id" value={id} />
          <label htmlFor={`alasan-${id}`} className="t-label mb-2 block">
            Alasan banding
          </label>
          <textarea
            id={`alasan-${id}`}
            name="alasan"
            required
            minLength={10}
            maxLength={500}
            rows={4}
            autoFocus
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            className="w-full rounded-md border border-line bg-raised p-4 t-body focus:border-action"
          />
          {state.error && (
            <p role="alert" className="mt-2 rounded-md bg-red-100 p-4 t-body-sm text-red-600">
              {state.error}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="btn-anim mt-3 min-h-12 w-full rounded-md bg-action px-6 t-label text-on-action active:bg-action-pressed disabled:bg-sunken disabled:text-fg-disabled"
          >
            {pending ? "Mengirim…" : "Kirim banding"}
          </button>
        </form>
      )}
    </>
  );
}
