import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, getMyOffers } from "@/lib/api";
import { ButtonLink, EmptyState } from "@/components/ui";
import { money, whenWords } from "@/lib/format";

export const dynamic = "force-dynamic";

const STATE: Record<string, { label: string; tone: string }> = {
  WAITING: { label: "مستنية رد صاحب الطلب", tone: "bg-saffron-100 text-saffron-600" },
  CHOSEN: { label: "اتقبلت", tone: "bg-brand-50 text-brand-700" },
  DONE: { label: "خلصت", tone: "bg-brand-50 text-brand-700" },
  DISPUTED: { label: "متنازع عليها", tone: "bg-saffron-100 text-saffron-600" },
  CANCELLED: { label: "اتلغى الطلب", tone: "bg-sand-deep text-muted" },
  NOT_CHOSEN: { label: "اختار حد تاني", tone: "bg-sand-deep text-muted" },
  WITHDRAWN: { label: "سحبتها", tone: "bg-sand-deep text-muted" },
};

export default async function MyOffersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "EXECUTOR") redirect("/tasks");

  const offers = await getMyOffers();

  return (
    <div className="container-page max-w-3xl py-4">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">عروضي</h1>
          <p className="mt-1 text-sm text-muted">كل عرض عملته، ووصل لفين.</p>
        </div>
        <ButtonLink href="/available">شوف الطلبات المتاحة</ButtonLink>
      </div>

      {offers.length === 0 ? (
        <EmptyState
          title="لسه مبعتتش عرض"
          body="افتح طلب من الطلبات المتاحة، وابعت سعرك. عروضك هتظهر هنا بحالتها."
          action={<ButtonLink href="/available">شوف الطلبات المتاحة</ButtonLink>}
        />
      ) : (
        <ul className="space-y-3">
          {offers.map((offer) => {
            const state = STATE[offer.state] ?? STATE.WAITING;
            return (
              <li key={offer.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="num text-xl font-bold leading-none text-brand-600">{money(offer.amount_piasters)}</p>
                    <p className="mt-1 text-xs text-muted">
                      {(offer.commission_piasters ?? 0) > 0
                        ? `هتاخد ${money(offer.net_piasters ?? offer.amount_piasters - offer.commission_piasters)} بعد عمولة الموقع ${money(offer.commission_piasters)}`
                        : "سعرك اللي عرضته"}
                    </p>
                  </div>
                  <span className={`chip shrink-0 ${state.tone}`}>{state.label}</span>
                </div>

                <Link href={`/tasks/${offer.task_id}`} className="mt-2 block">
                  <p className="line-clamp-1 text-sm font-bold">{offer.title}</p>
                  <p className="text-xs text-muted">
                    {offer.category} · #{offer.task_id} · {whenWords(offer.created_at)}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
