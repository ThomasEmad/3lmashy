"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, Button, Card, EmptyState } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { money } from "@/lib/format";
import type { NotificationRow } from "@/lib/types";

const KIND_TITLES: Record<string, string> = {
  NEW_OFFER: "عرض جديد على مشوارك",
  OFFER_ACCEPTED: "عرضك اتقبل",
  TASK_STATUS_CHANGED: "المشوار اتغيّر",
  ACCOUNT_VERIFICATION: "حسابك اتأكد",
  SECURITY_ALERT: "تنبيه أمان",
};

function line(row: NotificationRow): string {
  const p = row.payload ?? {};
  if (row.kind === "NEW_OFFER") {
    const amount = typeof p.amount_piasters === "number" ? money(p.amount_piasters) : "";
    return `${p.task_title ?? "مشوار"} · عرض بـ ${amount}`;
  }
  if (row.kind === "OFFER_ACCEPTED") {
    return `${p.task_title ?? "مشوار"} · صاحب المشوار اختارك`;
  }
  if (row.kind === "TASK_STATUS_CHANGED") {
    return `${p.task_title ?? "مشوار"}`;
  }
  return "";
}

export default function NotificationsPage() {
  const [rows, setRows] = useState<NotificationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const data = (await api.get("/api/v1/notifications/")) as { results: NotificationRow[] };
      setRows(data.results ?? []);
    } catch (caught) {
      if (caught instanceof RequestFailed) setError(caught.message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function markAll() {
    setBusy(true);
    try {
      await api.post("/api/v1/notifications/read-all/");
      await load();
    } catch (caught) {
      if (caught instanceof RequestFailed) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function markOne(id: number) {
    try {
      await api.post(`/api/v1/notifications/${id}/read/`);
      await load();
    } catch (caught) {
      if (caught instanceof RequestFailed) setError(caught.message);
    }
  }

  const unread = rows?.filter((row) => !row.is_read).length ?? 0;

  return (
    <div className="container-page max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">الإشعارات</h1>
          <p className="mt-1 text-sm text-muted">
            {unread > 0 ? `عندك ${unread} إشعار لسه مقروءتوش.` : "كله متقري، مفيش جديد."}
          </p>
        </div>
        {unread > 0 ? (
          <Button variant="secondary" onClick={markAll} disabled={busy}>
            علّم الكل مقروء
          </Button>
        ) : null}
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {rows === null ? (
        <Card>
          <p className="text-sm text-muted">بنجيب الإشعارات…</p>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState title="مفيش إشعارات لسه" body="أول ما يحصل حاجة على مشاويرك هتلاقيها هنا." />
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className={`rounded-2xl border p-4 ${
                row.is_read ? "border-line bg-surface" : "border-brand-300 bg-brand-50"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold">{KIND_TITLES[row.kind] ?? row.kind}</p>
                  <p className="mt-1 text-xs text-ink-soft">{line(row)}</p>
                </div>
                {!row.is_read ? (
                  <button
                    onClick={() => markOne(row.id)}
                    className="shrink-0 text-xs font-bold text-brand-700 hover:underline"
                  >
                    علّمه مقروء
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Link href="/tasks" className="text-sm text-muted hover:text-ink">
        ← رجوع لمشاويري
      </Link>
    </div>
  );
}
