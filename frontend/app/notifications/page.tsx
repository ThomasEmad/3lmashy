"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, Button, Card, EmptyState } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { STATUS_LABELS, money } from "@/lib/format";
import { SkeletonRows } from "@/components/Skeleton";
import type { NotificationRow } from "@/lib/types";

//: Every kind the server can write, in the words a person would use. A kind
//: with no entry would print a machine name in English, so the fallback is a
//: plain sentence rather than the raw code.
const KIND_TITLES: Record<string, string> = {
  NEW_OFFER: "عرض جديد على مشوارك",
  OFFER_ACCEPTED: "عرضك اتقبل",
  TASK_STATUS_CHANGED: "المشوار اتغيّر",
  ACCOUNT_VERIFICATION: "حسابك اتأكد",
  SECURITY_ALERT: "تنبيه أمان",
  DISPUTE_OPENED: "نزاع اتفتح على مشوار",
  DISPUTE_RESOLVED: "نزاع اتقفل",
  RATING_RECEIVED: "تقييم جديد وصلك",
  TASK_MESSAGE: "رسالة جديدة على مشوار",
  CUSTOMER_UNREACHABLE: "المنفّذ مش لاقي رد منك",
};

const FALLBACK_TITLE = "حاجة جديدة على مشوار";

function line(row: NotificationRow): string {
  const p = row.payload ?? {};
  const title = typeof p.task_title === "string" && p.task_title ? p.task_title : "مشوار";
  switch (row.kind) {
    case "NEW_OFFER": {
      const amount = typeof p.amount_piasters === "number" ? money(p.amount_piasters) : "";
      return amount ? `${title} · عرض بـ ${amount}` : title;
    }
    case "OFFER_ACCEPTED":
      return `${title} · صاحب المشوار اختارك`;
    case "TASK_STATUS_CHANGED": {
      const status = typeof p.status === "string" ? STATUS_LABELS[p.status] : undefined;
      return status ? `${title} · بقى ${status}` : title;
    }
    case "DISPUTE_OPENED":
      return `${title} · المشوار متوقف لحد ما نراجع`;
    case "DISPUTE_RESOLVED":
      return `${title} · راجعنا النزاع ووصلنا لقرار`;
    case "RATING_RECEIVED": {
      const score = typeof p.score === "number" ? p.score : null;
      return score ? `${title} · ${score} من 5` : title;
    }
    case "CUSTOMER_UNREACHABLE": {
      const who = typeof p.executor_name === "string" && p.executor_name ? p.executor_name : "المنفّذ";
      //: Same rule as the note on the task: the sentence follows the status
      //: the executor was in when they sent it.
      const where: Record<string, string> = {
        GOING_TO_PICKUP: "في الطريق للاستلام",
        PICKED_UP: "استلم الحاجة",
        IN_TRANSIT: "معاه الحاجة وفي السكة للتسليم",
      };
      const place = typeof p.status === "string" ? where[p.status] : undefined;
      return place
        ? `${title} · ${who} ${place} ومش لاقي رد منك، راجع تليفونك.`
        : `${title} · ${who} مش لاقي رد منك، راجع تليفونك.`;
    }
    case "TASK_MESSAGE": {
      const sender = typeof p.sender_name === "string" && p.sender_name ? p.sender_name : "الطرف التاني";
      return `${title} · رسالة من ${sender}`;
    }
    case "ACCOUNT_VERIFICATION":
      return "رقمك اتأكد، وتقدر تنشر وتاخد مشاوير.";
    case "SECURITY_ALERT":
      return "في حاجة على حسابك محتاجة مراجعتك من صفحة الأمان.";
    default:
      return title;
  }
}

function taskId(row: NotificationRow): number | null {
  const id = row.payload?.task_id;
  return typeof id === "number" ? id : null;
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
        <SkeletonRows count={4} />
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
                <div className="min-w-0">
                  <p className="text-sm font-bold">{KIND_TITLES[row.kind] ?? FALLBACK_TITLE}</p>
                  <p className="mt-1 text-xs text-ink-soft">{line(row)}</p>
                  {taskId(row) ? (
                    <Link
                      href={`/tasks/${taskId(row)}`}
                      className="mt-2 inline-block text-[11px] font-semibold text-brand-700 underline"
                    >
                      افتح المشوار
                    </Link>
                  ) : null}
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
