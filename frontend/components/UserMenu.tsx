"use client";

import Link from "next/link";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export function UserMenu({ name, roleLabel }: { name: string; roleLabel: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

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
      <Link
        href="/account"
        className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40"
      >
        حسابي
      </Link>
      <Link
        href="/notifications"
        className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40"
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
        className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40"
      >
        الأمان
      </Link>
      <button
        onClick={logout}
        disabled={busy}
        className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-line/40"
      >
        خروج
      </button>
    </div>
  );
}
