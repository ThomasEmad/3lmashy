import Link from "next/link";
import type { Task } from "@/lib/types";
import { dateTime, money } from "@/lib/format";
import { StatusChip } from "./StatusChip";

/**
 * The numbers on a card, each under its own name and never the same number
 * twice. A published task with no offer yet has one number, not two identical
 * ones, and the customer reads the total he pays while the executor reads the
 * price he takes.
 */
function moneyPairs(task: Task, viewer?: "customer" | "executor" | null): { label: string; value: number }[] {
  const agreed = task.agreed_amount_piasters;
  const total = task.order_value_piasters;
  const budget = task.budget_piasters;
  if (viewer === "customer") {
    const pairs = [{ label: "الإجمالي", value: total }];
    if (budget !== total) pairs.push({ label: "الميزانية", value: budget });
    return pairs;
  }
  const pairs = [{ label: agreed != null ? "سعر المشوار" : "الميزانية", value: agreed ?? budget }];
  if (agreed != null) {
    if (budget !== agreed) pairs.push({ label: "الميزانية", value: budget });
  } else if (total !== budget) {
    pairs.push({ label: "الإجمالي", value: total });
  }
  return pairs;
}

export function TaskCard({
  task,
  href,
  viewer,
}: {
  task: Task;
  href?: string;
  //: Which side of this task the reader is on. The two sides use different
  //: words for the same thing, so the card says which one he is looking at
  //: rather than leaving him to infer it from the word.
  viewer?: "customer" | "executor" | null;
}) {
  const pairs = moneyPairs(task, viewer);
  return (
    <Link
      href={href ?? `/tasks/${task.id}`}
      className="card block p-4 transition-colors hover:border-brand-300 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="line-clamp-2 font-display text-lg font-bold leading-snug">{task.title}</p>
          <p className="mt-1 text-xs text-muted">
            {task.category_name_ar} · #{task.id}
            {viewer ? (
              <span className="mr-2 rounded-full bg-sand-deep px-2 py-0.5 text-2xs font-bold text-ink-soft">
                {viewer === "customer" ? "انت الطالب" : "انت المنفّذ"}
              </span>
            ) : null}
          </p>
        </div>
        <StatusChip status={task.status} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm">
        {pairs.map((pair) => (
          <div key={pair.label} className={pairs.length === 1 ? "col-span-2" : ""}>
            <dt className="t-label">{pair.label}</dt>
            <dd className="num mt-0.5 text-base font-bold text-ink">{money(pair.value)}</dd>
          </div>
        ))}
        <div className="col-span-2">
          <dt className="t-label">من</dt>
          <dd className="mt-0.5 truncate">{task.pickup_address}</dd>
        </div>
        {task.weight_kg ? (
          <div className="col-span-2">
            <dt className="t-label">الحاجة</dt>
            <dd className="num mt-0.5">
              {Number(task.weight_kg)} كجم · حجم{" "}
              {{ SMALL: "صغير", MEDIUM: "متوسط", LARGE: "كبير" }[task.size_class ?? "SMALL"] ?? "صغير"}
              {task.is_custom_request ? " · طلب مخصص" : ""}
            </dd>
          </div>
        ) : null}
      </dl>

      <p className="mt-3 border-t border-line-soft pt-3 text-xs text-muted">
        {task.scheduled_at ? `الميعاد: ${dateTime(task.scheduled_at)}` : `أُنشئ: ${dateTime(task.created_at)}`}
      </p>
    </Link>
  );
}
