import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";
import { BottomNav } from "@/components/BottomNav";
import { getCurrentUser } from "@/lib/api";

export const metadata: Metadata = {
  title: "عالماشي — مشاويرك وحاجاتك",
  description:
    "عالماشي منصة مصرية تربط اللي محتاج حاجة باللي رايح في نفس الطريق. اطلب توصيل، شراء، أو مشوار، وتابع الطلب خطوة بخطوة.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0E6B5B",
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
        <footer className="hidden border-t border-line/70 py-8 text-center text-xs text-muted sm:block">
          عالماشي — منصة مهام ومشاوير بين الناس في مصر
        </footer>
      </body>
    </html>
  );
}
