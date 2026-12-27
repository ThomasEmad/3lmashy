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
  const isStaff = user.role === "STAFF";

  return (
    <div className="container-page">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            {isStaff ? "المشاوير على المنصة" : isCustomer ? "طلباتي" : "المشاوير اللي استلمتها"}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {isStaff
              ? "كل المشاوير، وحالة كل واحد منها. أدوات الفريق في لوحة عالماشي."
              : isCustomer
                ? "كل طلب نشرته، وحالته دلوقتي."
                : "المشاوير اللي استلمتها أو لسه شغّال عليها."}
          </p>
        </div>
        {isCustomer ? (
          <ButtonLink href="/tasks/new">اطلب حاجة</ButtonLink>
        ) : isStaff ? (
          <ButtonLink href="/staff">لوحة فريق عالماشي</ButtonLink>
        ) : null}
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          title={isCustomer ? "لسه مفيش طلبات" : "لسه مفيش مشاوير"}
          body={
            isCustomer
              ? "ابدأ بطلب، واختار نوع الطلب اللي يناسب اللي محتاجه."
              : "لما تاخد مشوار من صفحة المشاوير المتاحة هيظهر هنا."
          }
          action={isCustomer ? <ButtonLink href="/tasks/new">اطلب أول حاجة</ButtonLink> : undefined}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              viewer={isCustomer ? "customer" : "executor"}
            />
          ))}
        </div>
      )}
    </div>
  );
}
