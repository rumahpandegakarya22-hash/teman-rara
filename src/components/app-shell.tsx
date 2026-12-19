"use client";

import { usePathname } from "next/navigation";
import PageTransition from "@/components/page-transition";
import { SidebarNav } from "@/components/bottom-nav";

// Halaman dengan grid dua kolom di desktop. Halaman form/detail tetap sempit supaya nyaman dibaca.
const HALAMAN_LEBAR = ["/", "/kamar", "/pengaduan", "/profil"];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Halaman masuk/daftar berdiri sendiri, tanpa sidebar.
  const polos = pathname.startsWith("/masuk") || pathname.startsWith("/daftar");
  const lebar = HALAMAN_LEBAR.includes(pathname);

  return (
    <>
      {!polos && <SidebarNav />}
      <div className={polos ? "" : "lg:pl-60"}>
        <div
          className={`safe-top mx-auto min-h-dvh w-full pb-24 lg:pb-12 ${
            lebar ? "max-w-[720px] md:max-w-[880px] lg:max-w-[1080px]" : "max-w-[720px]"
          }`}
        >
          <PageTransition>{children}</PageTransition>
        </div>
      </div>
    </>
  );
}
