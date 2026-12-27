import Link from "next/link";
import type { User } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/format";
import { BrandMark } from "./ui";
import { NavLinks } from "./NavLinks";
import { UserMenu } from "./UserMenu";

export function AppHeader({ user }: { user: User | null }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-sand/95 backdrop-blur">
      <div className="container-page flex h-14 items-center justify-between gap-2 sm:gap-3">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="flex flex-col leading-none">
            <span className="font-display text-lg font-bold leading-none">عالماشي</span>
            <span className="mt-1 text-2xs text-muted">مشاويرك وحاجاتك</span>
          </span>
        </Link>

        <NavLinks role={user?.role ?? null} />

        {user ? (
          <UserMenu name={user.name} roleLabel={ROLE_LABELS[user.role] ?? ""} />
        ) : (
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="btn btn-ghost btn-sm hidden sm:inline-flex"
            >
              تسجيل الدخول
            </Link>
            <Link
              href="/register"
              className="btn btn-primary btn-sm"
            >
              إنشاء حساب
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
