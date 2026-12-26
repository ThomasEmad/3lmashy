import Link from "next/link";
import type { Task } from "@/lib/types";
import { StatusChip } from "./StatusChip";
import { Card } from "./ui";
import { dateTime, money } from "@/lib/format";
import { placeLine } from "@/lib/address";

/**
 * A task somebody else published.
 *
 * The live map shows every open task to everyone, so a tap on a pin has to lead
 * somewhere. The full details page belongs to the customer and the executor
 * carrying it — it carries offers, handover codes and the other side's phone —
 * so a stranger gets the public part here instead of a 404.
 */
export function TaskPreview({ task }: { task: Task }) {
  const fromPlace = placeLine(task.pickup_place_name, task.pickup_address);
  const toPlace =
    task.destination_address || task.destination_place_name
      ? placeLine(task.destination_place_name, task.destination_address)
      : null;

  return (
    <div className="container-page max-w-2xl space-y-4 py-4">
      <Card className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-muted">{task.category_name_ar}</p>
            <h1 className="mt-1 font-display text-xl font-bold leading-snug">{task.title}</h1>
          </div>
          <StatusChip status={task.status} />
        </div>

        <p className="num text-lg font-bold">{money(task.order_value_piasters)}</p>

        <dl className="space-y-2 border-t border-line pt-3 text-sm">
          <div>
            <dt className="text-[11px] text-muted">من</dt>
            <dd className="mt-0.5">{fromPlace.title}</dd>
            {fromPlace.sub ? <dd className="text-[11px] text-muted">{fromPlace.sub}</dd> : null}
          </div>
          {task.destination_address || task.destination_place_name ? (
            <div>
              <dt className="text-[11px] text-muted">إلى</dt>
              <dd className="mt-0.5">{toPlace?.title}</dd>
              {toPlace?.sub ? <dd className="text-[11px] text-muted">{toPlace.sub}</dd> : null}
            </div>
          ) : null}
          {task.scheduled_at ? (
            <div>
              <dt className="text-[11px] text-muted">الميعاد</dt>
              <dd className="num mt-0.5">{dateTime(task.scheduled_at)}</dd>
            </div>
          ) : null}
        </dl>

        <p className="border-t border-line pt-3 text-[11px] leading-5 text-ink-soft">
          التفاصيل الكاملة — العروض، وأرقام التسليم، وكلام الطرفين — بتظهر لصاحب الطلب وللمنفّذ اللي
          بيشتغل عليه بس.
        </p>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/available"
          className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold"
        >
          شوف الطلبات المتاحة
        </Link>
        <Link
          href="/tasks/new"
          className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold"
        >
          اطلب حاجة
        </Link>
      </div>
    </div>
  );
}
