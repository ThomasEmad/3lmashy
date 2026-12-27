import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";
import { BottomNav } from "@/components/BottomNav";
import { ServiceWorker } from "@/components/ServiceWorker";
import { getCurrentUser } from "@/lib/api";

export const metadata: Metadata = {
  title: "عالماشي — مشاويرك وحاجاتك",
  applicationName: "عالماشي",
  //: What Android and iOS read when the site is added to the home screen.
  appleWebApp: { capable: true, title: "عالماشي", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon-180.png", sizes: "180x180", type: "image/png" }],
  },
  description:
    "عالماشي منصة مصرية تربط اللي محتاج حاجة باللي رايح في نفس الطريق. اطلب توصيل، شراء، أو مشوار، وتابع الطلب خطوة بخطوة.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  //: The app's own colour, not the browser's: the installed window draws this
  //: around the status bar.
  themeColor: "#000000",
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Noto+Kufi+Arabic:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh">
        <AppHeader user={user} />
        <main className="pb-24 pt-4 sm:pb-12">{children}</main>
        <BottomNav role={user?.role ?? null} />
        <ServiceWorker />
        <footer className="hidden border-t border-line/70 py-8 text-center text-xs text-muted sm:block">
          عالماشي — منصة مهام ومشاوير بين الناس في مصر
        </footer>
      </body>
    </html>
  );
}
