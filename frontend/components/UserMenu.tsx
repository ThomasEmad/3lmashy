"use client";

import Link from "next/link";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function UserMenu({ name, roleLabel }: { name: string; roleLabel: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  //: A narrow phone cannot hold five buttons, and folding the three secondary
  //: links away left them with no route at all: حسابي, الإشعارات and الأمان were
  //: unreachable on a 360px screen. They live behind one button there instead.
  const [menuOpen, setMenuOpen] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await api.post("/api/v1/auth/logout/");
      router.push("/");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <div className="hidden text-end sm:block">
        <p className="text-sm font-semibold leading-tight">{name}</p>
        <p className="text-[11px] text-muted">{roleLabel}</p>
      </div>
      <div className="relative sm:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-expanded={menuOpen}
          aria-label="قائمة حسابك"
          className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40"
        >
          ☰
        </button>
        {menuOpen ? (
          <div className="absolute end-0 z-50 mt-2 w-40 overflow-hidden rounded-xl border border-line bg-surface shadow-lift">
            <Link href="/account" className="block px-3 py-2 text-xs font-semibold hover:bg-line/40">
              حسابي
            </Link>
            <Link
              href="/notifications"
              className="block px-3 py-2 text-xs font-semibold hover:bg-line/40"
            >
              الإشعارات
            </Link>
            <Link
              href="/settings/phone"
              className="block px-3 py-2 text-xs font-semibold hover:bg-line/40"
            >
              رقمي
            </Link>
            <Link
              href="/settings/security"
              className="block px-3 py-2 text-xs font-semibold hover:bg-line/40"
            >
              الأمان
            </Link>
          </div>
        ) : null}
      </div>
      <Link
        href="/account"
        className="hidden rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40 sm:block"
      >
        حسابي
      </Link>
      <Link
        href="/notifications"
        className="hidden rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40 sm:block"
      >
        الإشعارات
      </Link>
      <Link
        href="/settings/phone"
        className="hidden rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40 sm:block"
      >
        رقمي
      </Link>
      <Link
        href="/settings/security"
        className="hidden rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40 sm:block"
      >
        الأمان
      </Link>
      <button
        onClick={logout}
        disabled={busy}
        className="shrink-0 whitespace-nowrap rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40"
      >
        خروج
      </button>
    </div>
  );
}
