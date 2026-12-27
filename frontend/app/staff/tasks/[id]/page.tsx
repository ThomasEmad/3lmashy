import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { apiGet, getCurrentUser } from "@/lib/api";
import { StaffShell, AuditNotice } from "@/components/StaffShell";
import { StatusChip } from "@/components/StatusChip";
import { Timeline } from "@/components/Timeline";
import { InterventionForm } from "@/components/InterventionForm";
import { StaffMoneyPanel } from "@/components/StaffMoneyPanel";
import { Card } from "@/components/ui";
import { dateTime, money, STATUS_LABELS } from "@/lib/format";
import { placeLine } from "@/lib/address";
import type { Task } from "@/lib/types";

export const dynamic = "force-dynamic";

const TERMINAL = ["COMPLETED", "CANCELLED"];

export default async function StaffTaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STAFF") redirect("/tasks");

  const result = await apiGet<Task>(`/api/v1/admin/tasks/${id}/`);
  const task = result.data;
  if (!task) notFound();

  const fromPlace = placeLine(task.pickup_place_name, task.pickup_address);
  const toPlace =
    task.destination_address || task.destination_place_name
      ? placeLine(task.destination_place_name, task.destination_address)
      : null;

  return (
    <StaffShell
      title={`طلب #${task.id}`}
      subtitle={`${task.category_name_ar} · صاحب الطلب: ${task.customer_name}`}
      active="/staff/tasks"
    >
      <Link href="/staff/tasks" className="mb-4 inline-block text-sm text-muted hover:text-ink">
        ← كل المشاوير
      </Link>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-5">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <StatusChip status={task.status} />
                <h2 className="mt-3 font-display text-xl font-bold">{task.title}</h2>
              </div>
              <div className="text-end">
                <p className="text-xs text-muted">إجمالي القيمة</p>
                <p className="num text-lg font-bold text-brand-700">{money(task.order_value_piasters)}</p>
              </div>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">الاستلام</dt>
                <dd>
                  {fromPlace.title}
                  {fromPlace.sub ? <span className="block text-xs text-muted">{fromPlace.sub}</span> : null}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">الوصول</dt>
                <dd>
                  {toPlace ? toPlace.title : "—"}
                  {toPlace?.sub ? <span className="block text-xs text-muted">{toPlace.sub}</span> : null}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">محتاجه إمتى؟</dt>
                <dd>{dateTime(task.scheduled_at)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">أُنشئ</dt>
                <dd>{dateTime(task.created_at)}</dd>
              </div>
              {task.intervention_origin ? (
                <div>
                  <dt className="text-xs text-muted">دخل التدخل من</dt>
                  <dd>{STATUS_LABELS[task.intervention_origin] ?? task.intervention_origin}</dd>
                </div>
              ) : null}
              {task.fraud_review_origin ? (
                <div>
                  <dt className="text-xs text-muted">مراجعة الأمان من</dt>
                  <dd>{STATUS_LABELS[task.fraud_review_origin] ?? task.fraud_review_origin}</dd>
                </div>
              ) : null}
            </dl>
          </Card>

          <Card>
            <h2 className="font-display text-base font-bold">تتبع المشوار الكامل</h2>
            <p className="mb-4 mt-1 text-xs text-muted">كل صف هنا مصدره TaskStateHistory، مفيش تعديل يدوي.</p>
            <Timeline rows={task.state_history ?? []} />
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="font-display text-base font-bold">تدخل إداري</h2>
            <p className="mb-4 mt-1 text-xs text-muted">
              بيوقف الطلب عن المسار العادي، وبيفضل مسجل بسببه واسمك.
            </p>
            <InterventionForm taskId={task.id} disabled={TERMINAL.includes(task.status)} />
            <div className="mt-4">
              <StaffMoneyPanel taskId={task.id} />
            </div>
          </Card>
          <AuditNotice />
        </div>
      </div>
    </StaffShell>
  );
}
