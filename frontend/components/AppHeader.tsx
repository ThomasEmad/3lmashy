import Link from "next/link";
import type { User } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/format";
import { BrandMark } from "./ui";
import { NavLinks } from "./NavLinks";
import { UserMenu } from "./UserMenu";

export function AppHeader({ user }: { user: User | null }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-sand/90 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="flex flex-col leading-none">
            <span className="font-display text-lg font-bold">عالماشي</span>
            <span className="mt-1 text-[11px] text-muted">مشاويرك وحاجاتك</span>
          </span>
        </Link>

        <NavLinks role={user?.role ?? null} />

        {user ? (
          <UserMenu name={user.name} roleLabel={ROLE_LABELS[user.role] ?? ""} />
        ) : (
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-line/40 sm:block"
            >
              تسجيل اليلا ندخل
            </Link>
            <Link
              href="/register"
              className="rounded-xl bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              إنشاء حساب
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
