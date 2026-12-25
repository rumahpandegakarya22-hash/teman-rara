"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { formatRupiah } from "@/lib/format";

/** Nominal yang bergerak ke nilai baru. Teks ditulis langsung ke DOM agar tidak render ulang tiap frame. */
export default function AngkaNaik({
  nilai,
  dariNol = false,
  durasi = 0.35,
}: {
  nilai: number;
  dariNol?: boolean;
  durasi?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const tampil = useRef(dariNol ? 0 : nilai);
  const diam = useReducedMotion();
  // Teks dari React dibekukan supaya angka baru tidak berkedip sebelum animasi mulai.
  const [awal] = useState(() => formatRupiah(nilai));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tulis = (n: number) => {
      tampil.current = n;
      el.textContent = formatRupiah(n);
    };
    if (diam) return tulis(nilai);
    const gerak = animate(tampil.current, nilai, { duration: durasi, ease: "easeOut", onUpdate: tulis });
    return () => gerak.stop();
  }, [nilai, durasi, diam]);

  return <span ref={ref}>{awal}</span>;
}
