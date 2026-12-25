import { STATUS_LABELS, dateTime, reasonLabel } from "@/lib/format";
import type { StateHistoryRow } from "@/lib/types";

export function Timeline({ rows }: { rows: StateHistoryRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted">لسه مفيش حركة على الطلب.</p>;
  }
  return (
    <ol className="relative space-y-4 border-s border-line ps-5">
      {rows.map((row, index) => {
        const latest = index === rows.length - 1;
        return (
          <li key={row.id} className="relative">
            <span
              className={`absolute -start-[26px] top-1.5 flex h-3 w-3 items-center justify-center rounded-full ring-4 ring-sand ${
                latest ? "bg-brand-600" : "bg-line"
              }`}
            />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-sm font-semibold text-ink">
                {row.from_status ? `${STATUS_LABELS[row.from_status] ?? row.from_status} ← ` : ""}
                {STATUS_LABELS[row.to_status] ?? row.to_status}
              </p>
              <span className="text-xs text-muted">{dateTime(row.created_at)}</span>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {row.actor_name ?? (row.actor_role === "SYSTEM" ? "النظام" : "—")}
              {row.reason ? ` · ${reasonLabel(row.reason)}` : ""}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
