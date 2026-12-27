import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGet, getCurrentUser } from "@/lib/api";
import { StaffGate } from "@/components/StaffGate";
import { StaffShell, AuditNotice } from "@/components/StaffShell";
import { StatusChip } from "@/components/StatusChip";
import { EmptyState } from "@/components/ui";
import { dateTime, money } from "@/lib/format";
import type { Paginated, Task } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function StaffTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STAFF") redirect("/tasks");

  const { status } = await searchParams;
  const query = status ? `?status=${status}&page_size=50` : "?page_size=50";
  const result = await apiGet<Paginated<Task>>(`/api/v1/admin/tasks/${query}`);
  const tasks = result.data?.results ?? [];

  const filters = [
    { label: "الكل", value: "" },
    { label: "منشور", value: "PUBLISHED" },
    { label: "شغّال", value: "IN_TRANSIT" },
    { label: "محتاج تدخل مننا", value: "INTERVENTION_REQUIRED" },
    { label: "نزاع", value: "DISPUTED" },
  ];

  return (
    <StaffShell
      title="المشاوير"
      subtitle="كل مشوار على المنصة: افتحه، شوف مساره، واتدخل لو محتاج."
      active="/staff/tasks"
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {filters.map((filter) => (
          <Link
            key={filter.value}
            href={filter.value ? `/staff/tasks?status=${filter.value}` : "/staff/tasks"}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              (status ?? "") === filter.value
                ? "bg-brand-600"
                : "border border-line bg-surface text-ink-soft hover:bg-line/40"
            }`}
          >
            {filter.label}
          </Link>
        ))}
      </div>

      {tasks.length === 0 ? (
        <EmptyState title="مفيش مشاوير في الفلتر ده" body="جرّب فلتر تاني أو ارجع للكل." />
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <Link
              key={task.id}
              href={`/staff/tasks/${task.id}`}
              className="card block p-4 transition hover:border-brand-300 hover:shadow-lift"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-display text-base font-bold [overflow-wrap:anywhere]">
                    {task.title}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    #{task.id} · {task.category_name_ar} · {task.customer_name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="num text-sm font-bold text-brand-700">{money(task.order_value_piasters)}</span>
                  <StatusChip status={task.status} />
                </div>
              </div>
              <p className="mt-2 text-[11px] text-muted">آخر تحديث: {dateTime(task.created_at)}</p>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-5">
        <AuditNotice />
      </div>
    </StaffShell>
  );
}
