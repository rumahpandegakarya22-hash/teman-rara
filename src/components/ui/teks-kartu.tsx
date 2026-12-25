"use client";

import { motion, type Variants } from "motion/react";

// Tiap kartu mengatur urutan barisnya sendiri, supaya daftar panjang tidak makin lama muncul.
// Keadaan hidden/show diwarisi dari StaggerContainer.
const kartu: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.12 } } };
const baris: Variants = {
  hidden: { opacity: 0, x: -14 },
  show: { opacity: 1, x: 0, transition: { duration: 0.32, ease: [0.2, 0, 0, 1] } },
};

export function TeksKartu({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div className={className} variants={kartu}>
      {children}
    </motion.div>
  );
}

export function Baris({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div className={`baris-teks ${className ?? ""}`} variants={baris}>
      {children}
    </motion.div>
  );
}
