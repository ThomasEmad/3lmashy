import { redirect } from "next/navigation";
import { getCurrentUser, getTasks } from "@/lib/api";
import { TaskCard } from "@/components/TaskCard";
import { ButtonLink, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function MyTasksPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const tasks = await getTasks();
  const isCustomer = user.role === "CUSTOMER";

  return (
    <div className="container-page">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{isCustomer ? "طلباتي" : "الطلبات المرتبطة بيا"}</h1>
          <p className="mt-2 text-sm text-muted">
            {isCustomer
              ? "كل طلب نشرته، وحالته الحالية."
              : "الطلبات اللي قبلتها أو شغّال عليها."}
          </p>
        </div>
        {isCustomer ? <ButtonLink href="/tasks/new">طلب جديد</ButtonLink> : null}
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          title={isCustomer ? "لسه مفيش طلبات" : "مفيش طلبات لسه"}
          body={
            isCustomer
              ? "ابدأ بطلب جديد، واختار التصنيف اللي يناسب اللي محتاجه."
              : "لما تستلم طلب من صفحة الطلبات المتاحة هيظهر هنا."
          }
          action={isCustomer ? <ButtonLink href="/tasks/new">اطلب أول حاجة</ButtonLink> : undefined}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}
