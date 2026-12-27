import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, getTasksPage } from "@/lib/api";
import { AcceptTaskButton } from "@/components/AcceptTaskButton";
import { ButtonLink, EmptyState } from "@/components/ui";
import { TaskFilters } from "@/components/TaskFilters";
import { dateTime, money } from "@/lib/format";
import { placeLine } from "@/lib/address";

export const dynamic = "force-dynamic";

export default async function AvailableTasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "EXECUTOR") redirect("/tasks");

  const params = (await searchParams) ?? {};
  const filters = new URLSearchParams();
  filters.append("status", "PUBLISHED");
  filters.append("status", "RECEIVING_OFFERS");
  for (const key of ["q", "sort", "scheduled", "min_egp", "max_egp"] as const) {
    const value = params[key];
    const single = Array.isArray(value) ? value[0] : value;
    if (single) filters.set(key, single);
  }
  const page = Number(Array.isArray(params.page) ? params.page[0] : params.page) || 1;
  if (page > 1) filters.set("page", String(page));
  const listing = await getTasksPage(`?${filters.toString()}`);
  const tasks = listing.results;
  const moreParams = new URLSearchParams(filters);
  moreParams.delete("page");
  moreParams.set("page", String(page + 1));
  const moreHref = `/available?${moreParams.toString()}`;

  return (
    <div className="container-page">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">مشاوير للاخد</h1>
        <p className="mt-2 text-sm text-muted">
          المشاوير المنشورة اللي تقدر تستلمها دلوقتي. أول ما تستلم، بتتحول لصفحة طلباتك.
        </p>
      </div>

      <TaskFilters basePath="/available" />

      {tasks.length === 0 ? (
        <EmptyState
          title="مفيش مشاوير مطابقة"
          body="جرّب تدوّر بكلمة أقل، أو امسح الفلاتر. أول ما حد ينشر مشوار بيظهر هنا."
        />
      ) : (
        <>
        {listing.count > 0 ? (
          <p className="mb-3 text-xs text-muted">
            {listing.count} مشوار {page > 1 ? `· صفحة ${page}` : ""}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map((task) => (
            <article key={task.id} className="card flex flex-col p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <Link href={`/tasks/${task.id}`} className="block min-w-0 flex-1">
                  <p className="truncate font-display text-base font-bold [overflow-wrap:anywhere]">
                    {task.title}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {task.category_name_ar} · #{task.id}
                  </p>
                </Link>
                <span className="num shrink-0 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700">
                  {money(task.budget_piasters)}
                </span>
              </div>
              <div className="mt-4 space-y-2 text-xs text-ink-soft">
                {(() => {
                  const from = placeLine(task.pickup_place_name, task.pickup_address);
                  const to =
                    task.destination_address || task.destination_place_name
                      ? placeLine(task.destination_place_name, task.destination_address)
                      : null;
                  return (
                    <>
                      <p className="flex items-start gap-2">
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-600" />
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink">{from.title}</span>
                          {from.sub ? <span className="block text-[11px] text-muted">{from.sub}</span> : null}
                        </span>
                      </p>
                      {to ? (
                        <p className="flex items-start gap-2">
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-600/40" />
                          <span className="min-w-0">
                            <span className="block font-semibold text-ink">{to.title}</span>
                            {to.sub ? <span className="block text-[11px] text-muted">{to.sub}</span> : null}
                          </span>
                        </p>
                      ) : null}
                    </>
                  );
                })()}
              </div>
              <p className="mt-3 text-[11px] text-muted">
                {task.scheduled_at ? `محتاجه إمتى؟: ${dateTime(task.scheduled_at)}` : "من غير ميعاد محدد"}
              </p>
              <div className="mt-4 border-t border-line pt-3">
                <AcceptTaskButton taskId={task.id} />
              </div>
            </article>
          ))}
        </div>
        {listing.next ? (
          <div className="mt-5 text-center">
            <ButtonLink href={moreHref} variant="secondary">
              شوف مشاوير أكتر
            </ButtonLink>
          </div>
        ) : null}
        </>
      )}
    </div>
  );
}
