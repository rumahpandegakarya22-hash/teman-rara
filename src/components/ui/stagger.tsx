"use client";

import { motion, type Variants } from "motion/react";

const JEDA = 0.09;

// Sisa waktu logo pembuka: tanpa ini urutan selesai selagi layar masih tertutup.
const sisaSplash = () =>
  typeof document === "undefined" || document.documentElement.classList.contains("tanpa-splash") ? 0 : Math.max(0, 0.85 - performance.now() / 1000);

const container: Variants = {
  hidden: {},
  show: () => ({ transition: { staggerChildren: JEDA, delayChildren: sisaSplash() + 0.05 } }),
};

const grup: Variants = { hidden: {}, show: { transition: { staggerChildren: JEDA } } };

export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 26, scale: 0.95 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: "spring", stiffness: 240, damping: 21, opacity: { duration: 0.3 } },
  },
};

export const grupVariants = grup;

type Props = { children: React.ReactNode; className?: string };

/** Item 1 & 9 — hero-stagger: bungkus grup elemen yang muncul beruntun saat mount. */
export function StaggerContainer({ children, className }: Props) {
  return (
    <motion.div className={className} variants={container} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

/** Daftar di dalam container: isinya ikut beruntun satu per satu, bukan muncul sebagai satu blok. */
export function StaggerGroup({ children, className, as = "div" }: Props & { as?: "div" | "ul" }) {
  const Tag = motion[as];
  return (
    <Tag className={className} variants={grup}>
      {children}
    </Tag>
  );
}

export function StaggerItem({ children, className, as = "div" }: Props & { as?: "div" | "li" }) {
  const Tag = motion[as];
  return (
    <Tag className={`urut ${className ?? ""}`} variants={itemVariants}>
      {children}
    </Tag>
  );
}
