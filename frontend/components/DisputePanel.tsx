"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Select, Textarea } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import type { Role, Task } from "@/lib/types";

type DisputeRow = {
  id: number;
  opened_by: number;
  opened_by_name: string | null;
  category: string;
  description: string;
  status: string;
  resolution: string;
  resolved_by_name: string | null;
  resolved_at: string | null;
  created_at: string;
};

// PRD 12.1, in the words people actually use.
const CATEGORIES: Record<string, string> = {
  MISSING_ITEM: "حاجة ناقصة",
  DAMAGED_ITEM: "حاجة اتكسرت أو اتخربت",
  INCORRECT_PURCHASE: "جاب حاجة غلط",
  FAILED_DELIVERY: "محدش وصّل",
  UNAUTHORIZED_SPENDING: "صرف من غير إذني",
  DELAYED_EXECUTION: "اتأخر كتير",
  MISCONDUCT: "تعامل وحش",
  SUSPECTED_FRAUD: "حاسس إن فيه نصب",
};

const MIN_DETAILS = 15;

export function DisputePanel({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const router = useRouter();
  const [rows, setRows] = useState<DisputeRow[]>([]);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("MISSING_ITEM");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const accepted = task.offers?.find((offer) => offer.id === task.accepted_offer);
  const isCustomer = task.customer === userId;
  const isAcceptedExecutor = accepted?.executor === userId;
  const onTask = isCustomer || isAcceptedExecutor || role === "STAFF";
  const canOpen =
    (isCustomer || isAcceptedExecutor) &&
    (task.status === "DELIVERED" || task.status === "COMPLETED");

  useEffect(() => {
    api
      .get(`/api/v1/tasks/${task.id}/disputes/`)
      .then((data) => setRows((data as DisputeRow[]) ?? []))
      .catch(() => setRows([]))
      .finally(() => setLoaded(true));
  }, [task.id]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/tasks/${task.id}/disputes/`, { category, details });
      const fresh = (await api.get(`/api/v1/tasks/${task.id}/disputes/`)) as DisputeRow[];
      setRows(fresh ?? []);
      setOpen(false);
      setDetails("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر فتح النزاع.");
    } finally {
      setBusy(false);
    }
  }

  if (!onTask || (rows.length === 0 && !canOpen)) return null;

  return (
    <Card>
      <h2 className="font-display text-base font-bold">النزاعات</h2>
      <p className="mt-1 text-xs leading-5 text-muted">
        لو حاجة مش مظبوطة، قولها هنا. المشوار بيتقفل لحد ما نراجع، وبنسمع الطرفين قبل أي قرار.
      </p>

      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      {!loaded ? (
        <div className="mt-4 space-y-2" aria-hidden>
          <div className="h-16 animate-pulse rounded-xl bg-line/60" />
        </div>
      ) : null}

      {loaded && rows.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-xl border border-line p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold">{CATEGORIES[row.category] ?? "نزاع"}</span>
                <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] text-ink-soft">
                  {row.status === "OPEN" ? "مفتوح — بنراجعه" : "اتقفل"}
                </span>
              </div>
              <p className="mt-2 leading-6 text-ink-soft">{row.description}</p>
              <p className="mt-2 text-[11px] text-muted">
                فتحه {row.opened_by_name ?? "—"}
                {row.resolved_by_name ? ` · قفله ${row.resolved_by_name}` : ""}
              </p>
              {row.resolution ? (
                <p className="mt-2 rounded-lg bg-sand p-2 leading-6 text-ink-soft">
                  {row.resolution.replace(/^[A-Z_]+: /, "")}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {open ? (
        <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl bg-sand p-4">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-ink-soft">إيه اللي حصل؟</span>
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              {Object.entries(CATEGORIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-ink-soft">احكيلنا بالتفصيل</span>
            <Textarea
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="اكتب اللي حصل بالظبط، وإحنا هنراجعه مع الطرف التاني."
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || details.trim().length < MIN_DETAILS}>
              {busy ? "بنبعت…" : "ابعت النزاع"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
          </div>
        </form>
      ) : null}

      {canOpen && !open && rows.every((row) => row.status !== "OPEN") ? (
        <Button className="mt-4" variant="secondary" onClick={() => setOpen(true)}>
          في حاجة غلط؟ افتح نزاع
        </Button>
      ) : null}
    </Card>
  );
}
