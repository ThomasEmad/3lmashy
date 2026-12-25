import { redirect } from "next/navigation";
import { Suspense } from "react";
import { NewTaskForm } from "@/components/NewTaskForm";
import { Card } from "@/components/ui";
import { getCurrentUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function NewTaskPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "CUSTOMER") redirect("/tasks");

  return (
    <div className="container-page max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">انشر مشوار</h1>
        <p className="mt-2 text-sm text-muted">
          املأ التفاصيل، وهنحسب لك القيمة الإجمالية قبل ما تنشر.
        </p>
      </div>
      <Suspense fallback={<Card>…</Card>}>
        <NewTaskForm />
      </Suspense>
    </div>
  );
}
