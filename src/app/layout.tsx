import { ClerkProvider } from "@clerk/nextjs";
import { idID } from "@clerk/localizations";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import BottomNav from "@/components/bottom-nav";
import InstallPrompt from "@/components/install-prompt";
import MotionProvider from "@/components/motion-provider";
import AppShell from "@/components/app-shell";
import ServiceWorkerRegistrar from "@/components/service-worker-registrar";

export const metadata: Metadata = {
  title: "Teman Rara — Kost Tiga Dara",
  description: "Papan informasi, kamar, dan pengaduan penghuni Kost Tiga Dara.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Teman Rara" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8F6F2" },
    { media: "(prefers-color-scheme: dark)", color: "#201D1C" },
  ],
};

// Komponen Clerk tidak bisa memakai kelas Tailwind kita, jadi token diteruskan
// sebagai variabel. Nilai statis sebelumnya (bg terang + teks gelap) tabrakan
// dengan aplikasi yang dark-dominant sehingga teks kartu jadi terang di atas
// terang. Sekarang dipatok ke palet gelap merek supaya kontras konsisten.
const clerkVariables = {
  colorPrimary: "#E67B7E",
  colorText: "#F8F6F2",
  colorTextSecondary: "#B9AE9F",
  colorBackground: "#2A2726",
  colorInputText: "#F8F6F2",
  colorInputBackground: "#201D1C",
  colorDanger: "#E08387",
  colorSuccess: "#8CC08C",
  borderRadius: "12px",
  fontFamily: "var(--font-poppins)",
};

// Dijalankan sebelum layar digambar: logo pembuka hanya sekali per sesi.
const SKRIP_SPLASH = `try{sessionStorage.getItem("tr-splash")?document.documentElement.classList.add("tanpa-splash"):sessionStorage.setItem("tr-splash","1")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: SKRIP_SPLASH }} />
        <div className="splash" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-512.png" alt="" width={96} height={96} />
        </div>
        <ClerkProvider localization={idID} appearance={{ variables: clerkVariables }}>
          <MotionProvider>
            <ServiceWorkerRegistrar />
            <AppShell>{children}</AppShell>
            <InstallPrompt />
            <BottomNav />
          </MotionProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
