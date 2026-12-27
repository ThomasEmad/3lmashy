import Link from "next/link";
import type { Task } from "@/lib/types";
import { money, whenWords } from "@/lib/format";
import { taskPrice } from "@/lib/money";
import { StatusChip } from "./StatusChip";
import { placeLine } from "@/lib/address";

/**
 * The task card, used everywhere a task appears.
 *
 * The order is the order a person reads in: the price, then the route, then
 * what is being carried, then when, then the state and which side he is on.
 * One card, so the list, the map panel and the wallet cannot disagree.
 */
export function TaskCard({
  task,
  href,
  viewer,
  action,
}: {
  task: Task;
  href?: string;
  //: Which side of this task the reader is on. The two sides use different
  //: words for the same thing, so the card says which one he is looking at.
  viewer?: "customer" | "executor" | null;
  action?: { label: string; href: string };
}) {
  const price = taskPrice(task, viewer);
  const when = whenWords(task.scheduled_at);
  const weight = task.weight_kg ? Number(task.weight_kg) : null;
  const size = task.size_class ? { SMALL: "صغير", MEDIUM: "متوسط", LARGE: "كبير" }[task.size_class] : null;
  //: Each end of the route reads as the place's name, with the street under it
  //: when the map knew one. A street with no name is the address alone.
  const from = placeLine(task.pickup_place_name, task.pickup_address);
  const to =
    task.destination_address || task.destination_place_name
      ? placeLine(task.destination_place_name, task.destination_address)
      : null;

  return (
    <div className="card overflow-hidden">
      <Link href={href ?? `/tasks/${task.id}`} className="block p-4 transition-colors hover:bg-sand/60">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="num text-2xl font-bold leading-none tracking-tight text-brand-600">{money(price.value)}</p>
            <p className="mt-1 text-xs text-muted">{price.label}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <StatusChip status={task.status} />
            {viewer ? (
              <span className="text-2xs font-bold text-muted">
                {viewer === "customer" ? "انت الطالب" : "انت المنفّذ"}
              </span>
            ) : null}
          </div>
        </div>

        <p className="mt-2.5 line-clamp-1 break-words text-sm font-bold text-ink [overflow-wrap:anywhere]">
          {task.title}
        </p>
        <p className="text-xs text-muted">
          {task.category_name_ar} · #{task.id}
        </p>

        {/* The route: a dot, the pickup, a rule, a dot, the destination. */}
        <div className="mt-3 flex gap-2">
          <div className="flex flex-col items-center pt-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600" />
            <span className="my-0.5 w-px flex-1 bg-line" />
            <span className="h-2 w-2 shrink-0 rounded-full border-2 border-brand-600 bg-surface" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="min-w-0">
              <p className="line-clamp-1 text-sm leading-5 text-ink">{from.title}</p>
              {from.sub ? (
                <p className="line-clamp-1 text-[11px] leading-4 text-muted">{from.sub}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <p className="line-clamp-1 text-sm leading-5 text-ink-soft">
                {to ? to.title : "مكان الوصول لسه متحددش"}
              </p>
              {to?.sub ? <p className="line-clamp-1 text-[11px] leading-4 text-muted">{to.sub}</p> : null}
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {weight ? <span className="chip bg-sand-deep text-ink-soft">{weight} كجم</span> : null}
          {size ? <span className="chip bg-sand-deep text-ink-soft">{size}</span> : null}
          {task.is_custom_request ? <span className="chip bg-saffron-100 text-saffron-600">طلب مخصص</span> : null}
          {task.is_demo ? <span className="chip bg-sand-deep text-muted">تجريبي</span> : null}
          {when ? <span className="chip bg-surface text-muted">{when}</span> : null}
        </div>
      </Link>

      {action ? (
        <div className="border-t border-line-soft p-3">
          <Link href={action.href} className="btn btn-primary w-full">
            {action.label}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
