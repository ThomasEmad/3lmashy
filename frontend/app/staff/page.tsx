import { redirect } from "next/navigation";
import { apiGet, getCurrentUser } from "@/lib/api";
import { StaffGate } from "@/components/StaffGate";
import { StaffShell, AuditNotice } from "@/components/StaffShell";
import { Stat } from "@/components/ui";
import { STATUS_LABELS } from "@/lib/format";
import type { Dashboard } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function StaffDashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STAFF") redirect("/tasks");

  const result = await apiGet<Dashboard>("/api/v1/admin/dashboard/");
  const data = result.data;

  if (!data) {
    return (
      <StaffShell title="لوحة فريق عالماشي" active="/staff">
        <StaffGate status={result.status} />
      </StaffShell>
    );
  }

  const statuses = Object.entries(data.tasks.by_status).sort((a, b) => b[1] - a[1]);

  return (
    <StaffShell
      title="لوحة فريق عالماشي"
      subtitle="السوق من فوق: الناس، المشاوير، واللي محتاج تدخل مننا مننا."
      active="/staff"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="إجمالي الناس" value={data.users.total} hint={`${data.users.unverified} غير موثّق`} />
        <Stat label="طلبات نشطة" value={data.tasks.active} hint={`${data.tasks.published} منشور`} />
        <Stat
          label="محتاج تدخل مننا"
          value={data.tasks.intervention_required}
          hint={`${data.tasks.fraud_review} مراجعة أمان`}
        />
        <Stat label="خلص" value={data.tasks.completed} hint={`${data.tasks.disputed} نزاع`} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="card p-5">
          <h2 className="font-display text-base font-bold">المشاوير حسب الحالة</h2>
          {statuses.length === 0 ? (
            <p className="mt-3 text-sm text-muted">لسه مفيش مشاوير.</p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {statuses.map(([status, count]) => {
                const ratio = Math.round((count / Math.max(1, data.tasks.total)) * 100);
                return (
                  <li key={status}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">{STATUS_LABELS[status] ?? status}</span>
                      <span className="num text-muted">{count}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-brand-500" style={{ width: `${ratio}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="font-display text-base font-bold">الفريق وأنواع المشاوير</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">فريق عالماشي</dt>
                <dd className="num font-semibold">{data.users.by_role.STAFF ?? 0}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">عملاء</dt>
                <dd className="num font-semibold">{data.users.by_role.CUSTOMER ?? 0}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">منفّذين</dt>
                <dd className="num font-semibold">{data.users.by_role.EXECUTOR ?? 0}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2">
                <dt className="text-muted">تصنيفات مفعّلة</dt>
                <dd className="num font-semibold">
                  {data.categories.active} / {data.categories.total}
                </dd>
              </div>
            </dl>
          </div>
          <AuditNotice />
        </div>
      </div>
    </StaffShell>
  );
}
