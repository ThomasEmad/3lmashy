import { redirect } from "next/navigation";
import { apiGet, getCurrentUser } from "@/lib/api";
import { StaffGate } from "@/components/StaffGate";
import { StaffShell, AuditNotice } from "@/components/StaffShell";
import { EmptyState } from "@/components/ui";
import { ResolveDisputeForm } from "@/components/ResolveDisputeForm";
import { dateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

type DisputeRow = {
  id: number;
  task: number;
  task_title: string;
  task_status: string;
  opened_by_name: string | null;
  opened_by_phone: string | null;
  category: string;
  description: string;
  status: string;
  resolution: string;
  resolved_at: string | null;
  created_at: string;
};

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

export default async function StaffDisputesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STAFF") redirect("/tasks");

  const result = await apiGet<{ results: DisputeRow[] }>("/api/v1/admin/disputes/?status=OPEN&page_size=50");
  const rows = result.data?.results ?? [];

  return (
    <StaffShell
      title="النزاعات"
      subtitle="كل نزاع مفتوح، بكلام صاحبه زي ما كتبه، وقرارك مكتوب بالسبب."
      active="/staff/disputes"
    >
      <div className="mb-4">
        <AuditNotice>
          القرار بيتكتب في سجل التدقيق: مين أخده، والحالة قبل وبعد، والسبب. مفيش نزاع بيتقفل من غير سبب مكتوب.
        </AuditNotice>
      </div>

      {!result.data ? (
        <StaffGate status={result.status} />
      ) : rows.length === 0 ? (
        <EmptyState title="مفيش نزاعات مفتوحة" body="أي نزاع جديد من صاحب مشوار أو منفّذ هيظهر هنا على طول." />
      ) : (
        <ul className="space-y-4">
          {rows.map((row) => (
            <li key={row.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold">{CATEGORIES[row.category] ?? "نزاع"}</p>
                  <p className="mt-1 text-xs text-muted">
                    مشوار #{row.task} · {row.task_title}
                  </p>
                </div>
                <p className="text-[11px] text-muted">{dateTime(row.created_at)}</p>
              </div>
              <p className="mt-3 rounded-xl bg-sand p-3 text-sm leading-7 text-ink-soft">{row.description}</p>
              <p className="mt-2 text-[11px] text-muted">
                فتحه {row.opened_by_name ?? "—"} {row.opened_by_phone ? `· ${row.opened_by_phone}` : ""}
              </p>
              <ResolveDisputeForm disputeId={row.id} />
            </li>
          ))}
        </ul>
      )}
    </StaffShell>
  );
}
