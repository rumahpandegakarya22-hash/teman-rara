"use client";

import { motion, type Variants } from "motion/react";

const container: Variants = {
  hidden: {},
  // Jeda singkat: konten harus terasa langsung ada, bukan menunggu intro. Item muncul beruntun 0.04s.
  show: { transition: { staggerChildren: 0.04, delayChildren: 0.05 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.97 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.4, ease: [0.2, 0, 0, 1] } },
};

/** Item 1 & 9 — hero-stagger: bungkus grup elemen yang muncul beruntun saat mount. */
export function StaggerContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div className={className} variants={container} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div className={className} variants={item}>
      {children}
    </motion.div>
  );
}
