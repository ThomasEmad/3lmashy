import Link from "next/link";
import type { Task } from "@/lib/types";
import { dateTime, money } from "@/lib/format";
import { StatusChip } from "./StatusChip";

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
  return (
    <Link
      href={href ?? `/tasks/${task.id}`}
      className="card block p-4 transition hover:border-brand-300 hover:shadow-lift sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="line-clamp-2 font-display text-base font-bold leading-snug">{task.title}</p>
          <p className="mt-1 text-xs text-muted">
            {task.category_name_ar} · #{task.id}
            {viewer ? (
              <span className="mr-2 rounded-full bg-sand px-2 py-0.5 text-[10px] font-bold text-ink-soft">
                {viewer === "customer" ? "انت الطالب" : "انت المنفّذ"}
              </span>
            ) : null}
          </p>
        </div>
        <StatusChip status={task.status} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="text-muted">
            {task.agreed_amount_piasters != null ? "سعر المشوار" : "الميزانية"}
          </dt>
          <dd className="num mt-0.5 font-semibold">
            {money(task.agreed_amount_piasters ?? task.budget_piasters)}
          </dd>
        </div>
        <div>
          <dt className="text-muted">
            {task.agreed_amount_piasters != null ? "الميزانية" : "الإجمالي"}
          </dt>
          <dd className="num mt-0.5 font-semibold">
            {money(task.agreed_amount_piasters != null ? task.budget_piasters : task.order_value_piasters)}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted">من</dt>
          <dd className="mt-0.5 truncate">{task.pickup_address}</dd>
        </div>
        {task.weight_kg ? (
          <div className="col-span-2">
            <dt className="text-muted">الحاجة</dt>
            <dd className="num mt-0.5">
              {Number(task.weight_kg)} كجم · حجم{" "}
              {{ SMALL: "صغير", MEDIUM: "متوسط", LARGE: "كبير" }[task.size_class ?? "SMALL"] ?? "صغير"}
              {task.is_custom_request ? " · طلب مخصص" : ""}
            </dd>
          </div>
        ) : null}
      </dl>

      <p className="mt-3 border-t border-line/70 pt-3 text-[11px] text-muted">
        {task.scheduled_at ? `محتاجه إمتى؟: ${dateTime(task.scheduled_at)}` : `أُنشئ: ${dateTime(task.created_at)}`}
      </p>
    </Link>
  );
}
