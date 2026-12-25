"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Home, MessageSquareWarning, BedDouble, User } from "lucide-react";

const tabs = [
  { href: "/", label: "Beranda", icon: Home },
  { href: "/kamar", label: "Kamar", icon: BedDouble },
  { href: "/pengaduan", label: "Pengaduan", icon: MessageSquareWarning },
  { href: "/profil", label: "Profil", icon: User },
];

/** Latar menu aktif; `layoutId` yang sama membuatnya meluncur antar menu. */
function Pil({ id, bentuk }: { id: string; bentuk: string }) {
  return (
    <motion.span
      aria-hidden
      layoutId={id}
      transition={{ type: "spring", stiffness: 420, damping: 38 }}
      className={`absolute inset-0 bg-sunken/80 ${bentuk}`}
    />
  );
}

export default function BottomNav() {
  const pathname = usePathname();

  return (
    // Dock kaca mengambang — bentuk & material meniru dock Mini Apps Ops, warna
    // pakai token Teman Rara sendiri (--raised/--line lewat kelas bg-raised/border-line).
    <motion.nav layoutRoot aria-label="Navigasi utama" className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-3 safe-bottom lg:hidden">
      <ul className="mx-auto flex w-full max-w-[420px] gap-1 rounded-full border border-line/70 bg-raised/10 p-1.5 shadow-[var(--elev-3)] backdrop-blur-2xl backdrop-saturate-[1.8]">
        {tabs.map(({ href, label, icon: Icon }, i) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className="group relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-full py-2 transition-colors duration-150 hover:bg-sunken/60 active:bg-sunken/80"
              >
                {active && <Pil id="pil-dock" bentuk="rounded-full" />}
                {/* Item 2 — dock (micro): ikon terangkat/membesar saat aktif, mengecil saat ditekan. */}
                {/* Item 3 — delay per posisi (0.05s x index) biar urutan dock terasa beruntun. */}
                <motion.span
                  animate={{ y: active ? -3 : 0, scale: active ? 1.12 : 1 }}
                  whileTap={{ scale: 0.86 }}
                  transition={{ type: "spring", stiffness: 500, damping: 28, delay: i * 0.05 }}
                  className="relative flex"
                >
                  <Icon
                    size={24}
                    strokeWidth={active ? 2.25 : 1.75}
                    className={active ? "text-action" : "text-fg-secondary"}
                    aria-hidden
                  />
                </motion.span>
                <span className={`relative t-caption ${active ? "text-action font-semibold" : "text-fg-secondary"}`}>
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </motion.nav>
  );
}

/** Navigasi samping untuk layar lebar (>=1024px); di bawah itu dipakai dock bawah. */
export function SidebarNav() {
  const pathname = usePathname();

  return (
    <motion.nav
      layoutRoot
      aria-label="Navigasi utama"
      className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-line bg-raised/60 p-4 backdrop-blur-2xl lg:flex"
    >
      <div className="px-3 pb-6 pt-2">
        <p className="t-overline text-fg-secondary">Kost Tiga Dara</p>
        <p className="t-h3 mt-1">Teman Rara</p>
      </div>
      <ul className="flex flex-col gap-1">
        {tabs.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-12 items-center gap-3 rounded-lg px-3 transition-colors duration-150 hover:bg-sunken/60 ${
                  active ? "text-action" : "text-fg-secondary"
                }`}
              >
                {active && <Pil id="pil-sidebar" bentuk="rounded-lg" />}
                <Icon size={22} strokeWidth={active ? 2.25 : 1.75} className="relative" aria-hidden />
                <span className={`relative t-body ${active ? "font-semibold" : ""}`}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </motion.nav>
  );
}
