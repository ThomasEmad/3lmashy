"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, EmptyState, Input, Textarea } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { commissionOn, netAfterCommission } from "@/lib/money";
import { money } from "@/lib/format";
import type { RankedOffer, Role, Task } from "@/lib/types";

const FACTOR_LABELS: Record<string, string> = {
  price: "السعر",
  speed: "السرعة",
  reliability: "الالتزام",
  trust: "الثقة",
  verification: "التوثيق",
};

const FACTOR_ORDER = ["price", "speed", "reliability", "trust", "verification"];

// The API answers in English status names; the interface never shows one.
const OFFER_STATUS_LABELS: Record<string, string> = {
  PENDING: "مستني اختيار صاحب الطلب",
  ACCEPTED: "صاحب الطلب اختارك",
  WITHDRAWN: "سحبت عرضك",
  REJECTED: "صاحب الطلب اختار حد تاني",
  EXPIRED: "العرض ده انتهت مدته",
};

const ETA_CHOICES = [
  { value: "15", label: "ربع ساعة" },
  { value: "30", label: "نص ساعة" },
  { value: "45", label: "تلات تربع" },
  { value: "60", label: "ساعة" },
  { value: "90", label: "ساعة ونص" },
  { value: "120", label: "ساعتين" },
];

type Payload = {
  task: number;
  task_status: string;
  can_offer: boolean;
  offers: RankedOffer[];
  weights?: Record<string, number>;
  offer_window_closes_at?: string | null;
};

function etaLabel(minutes: number | null): string {
  if (!minutes) return "مش محدد";
  if (minutes < 60) return `يوصل في ${minutes} دقيقة`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `يوصل في ${hours} ساعة`;
}

function factorPercent(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 100);
}

export function OffersPanel({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const router = useRouter();
  const [payload, setPayload] = useState<Payload | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shared, setShared] = useState(false);
  const [running, setRunning] = useState<{ count: number; rows: { task_id: number; title: string; status: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  // Starts empty. Prefilling it with the customer's budget meant an executor who
  // typed their own price got the two numbers glued together: 61 + 65 = 6165.
  const [amount, setAmount] = useState<string>("");
  //: The offer being typed, and what is left of it after the site's cut.
  const typedPiasters = Math.round(Number(amount.replace(",", ".")) * 100);
  const offerCommission = commissionOn(typedPiasters, task.commission_rate_bps);
  const offerNet =
    Number.isFinite(typedPiasters) && typedPiasters > 0
      ? netAfterCommission(typedPiasters, task.commission_rate_bps)
      : null;
  const [eta, setEta] = useState<string>("30");
  const [message, setMessage] = useState<string>("");

  const isOwner = task.customer === userId;
  const isExecutor = role === "EXECUTOR";
  const canOffer = isExecutor && !isOwner && ["PUBLISHED", "RECEIVING_OFFERS"].includes(task.status);

  useEffect(() => {
    let alive = true;
    api
      .get(`/api/v1/tasks/${task.id}/offers/`)
      .then((data) => {
        if (!alive) return;
        setPayload(data as Payload);
      })
      .catch((caught) => {
        if (alive && caught instanceof RequestFailed) setError(caught.message);
      });
    return () => {
      alive = false;
    };
  }, [task.id]);

  async function sendOffer(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/tasks/${task.id}/offers/`, {
        amount_egp: amount,
        eta_minutes: eta ? Number(eta) : null,
        message,
      });
      const fresh = (await api.get(`/api/v1/tasks/${task.id}/offers/`)) as Payload;
      setPayload(fresh);
      router.refresh();
    } catch (caught) {
      if (caught instanceof RequestFailed) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(offerId: number) {
    setError(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/offers/${offerId}/withdraw/`);
      const fresh = (await api.get(`/api/v1/tasks/${task.id}/offers/`)) as Payload;
      setPayload(fresh);
    } catch (caught) {
      if (caught instanceof RequestFailed) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  async function choose(offerId: number) {
    setError(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/offers/${offerId}/select/`);
      router.refresh();
    } catch (caught) {
      if (caught instanceof RequestFailed) setError(caught.message);
    } finally {
      setBusy(false);
    }
  }

  const offers = payload?.offers ?? [];
  const mine = isExecutor ? offers.find((offer) => offer.executor === userId) : undefined;
  // Once somebody is picked the open offers close, so the customer's page keeps
  // showing who took the task instead of falling back to "no offers yet".
  //: A customer waiting on a first offer needs something to do, not a spinner:
  //: the link is how he gets the task in front of people he already knows.
  async function shareTask() {
    const url = `${window.location.origin}/tasks/${task.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setShared(true);
      setTimeout(() => setShared(false), 2500);
    } catch {
      window.prompt("انسخ اللينك ده", url);
    }
  }

  // An executor taking a second task should know what he is already carrying,
  // at the moment he offers, not after he is committed.
  useEffect(() => {
    if (!isExecutor) return;
    api
      .get("/api/v1/me/active-tasks/")
      .then((data) => setRunning(data as { count: number; rows: { task_id: number; title: string; status: string }[] }))
      .catch(() => setRunning(null));
  }, [isExecutor]);

  const accepted = task.offers?.find((offer) => offer.id === task.accepted_offer);
  const openForOffers = ["CREATED", "PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED"].includes(task.status);

  // An executor who already has an offer edits it, so the form starts from
  // what they said rather than from the customer's budget.
  if (!hydrated && mine && mine.status === "PENDING") {
    setHydrated(true);
    setAmount((mine.amount_piasters / 100).toFixed(0));
    setEta(mine.eta_minutes ? String(mine.eta_minutes) : "");
    setMessage(mine.message ?? "");
  }

  if (!isOwner && !isExecutor) return null;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold">العروض</h2>
          <p className="mt-1 text-xs text-muted">
            {isOwner
              ? "المنفذين بيقولوا سعرهم ووقتهم، وانت تختار. الترتيب مش بالسعر لوحده."
              : "قول سعرك وممكن توصل امتى، وصاحب الطلب هو اللي يختار."}
          </p>
          {isOwner && offers.length > 0 ? (
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              الأعمدة بتقارن العرض ده بالعروض التانية اللي هنا: السعر أرخص، والسرعة أسرع، والباقي من سجل المنفّذ. الترتيب بيجمع الخمسة، مش السعر لوحده.
            </p>
          ) : null}
        </div>
        {isOwner && offers.length > 0 ? (
          <span className="num rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
            {offers.length} عرض
          </span>
        ) : null}
      </div>

      {error ? (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      {canOffer && running && running.count > 0 ? (
        <div className="mt-4 rounded-xl border border-n00/40 bg-saffron-100/70 p-3">
          <p className="text-xs font-bold">عندك {running.count === 1 ? "مشوار" : `${running.count} مشاوير`} شغّال عليها دلوقتي</p>
          <ul className="mt-1 space-y-1 text-[11px] text-ink-soft">
            {running.rows.slice(0, 3).map((row) => (
              <li key={row.task_id}>
                <Link href={`/tasks/${row.task_id}`} className="underline">
                  {row.title}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-ink-soft">اتأكد إنك تلحقهم قبل ما تاخد غيرهم.</p>
        </div>
      ) : null}

      {canOffer ? (
        <form onSubmit={sendOffer} className="mt-4 space-y-3 rounded-xl bg-sand p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-ink-soft">سعرك (ج.م)</span>
              <Input
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                inputMode="decimal"
                placeholder={`الميزانية ${(task.budget_piasters / 100).toFixed(0)} ج.م`}
                required
              />
              {/* What he keeps, while he is still choosing the number: the cut
                  comes out of his side, so it belongs next to his price. */}
              {offerNet ? (
                <span className="num mt-1 block text-[11px] text-ink-soft">
                  هتاخد {money(offerNet)} بعد عمولة الموقع {money(offerCommission)}
                </span>
              ) : null}
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-ink-soft">توصل في قد ايه؟</span>
              <select
                value={eta}
                onChange={(event) => setEta(event.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm"
              >
                {ETA_CHOICES.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
                {/* an offer already made at a value the list does not carry */}
                {mine?.eta_minutes && !ETA_CHOICES.some((c) => c.value === String(mine.eta_minutes)) ? (
                  <option value={String(mine.eta_minutes)}>{mine.eta_minutes} دقيقة</option>
                ) : null}
                <option value="">مش متأكد</option>
              </select>
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-ink-soft">كلمة لصاحب الطلب (اختياري)</span>
            <Textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="مثال: أنا في نفس الشارع وهخلصه على طول."
            />
          </label>
          <p className="text-[11px] text-muted">التواصل كله جوه عالماشي.</p>
          <Button type="submit" disabled={busy}>
            {busy ? "بنبعت..." : mine ? "حدّث عرضي" : "ابعت العرض"}
          </Button>
        </form>
      ) : null}

      {isExecutor && mine ? (
        <div className="mt-4 rounded-xl border border-line p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">عرضك الحالي</span>
            <span className="text-end">
              <span className="num block text-lg font-bold text-brand-700">
                {money(mine.amount_piasters)}
              </span>
              <span className="num mt-0.5 block text-[11px] text-muted">
                هتاخد {money(netAfterCommission(mine.amount_piasters, task.commission_rate_bps))} بعد
                عمولة الموقع {money(commissionOn(mine.amount_piasters, task.commission_rate_bps))}
              </span>
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            {etaLabel(mine.eta_minutes)} · {OFFER_STATUS_LABELS[mine.status] ?? "عرضك عند صاحب الطلب"}
          </p>
          {mine.status === "PENDING" ? (
            <button
              type="button"
              onClick={() => withdraw(mine.id)}
              disabled={busy}
              className="mt-3 text-xs font-bold text-red-600 hover:underline"
            >
              اسحب عرضي
            </button>
          ) : null}
        </div>
      ) : null}

      {isOwner && offers.length === 0 && accepted ? (
        <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/40 p-4">
          <p className="text-xs font-bold text-brand-700">المنفّذ اللي اخترته</p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-sm font-bold">
              {accepted.executor_name}
              {accepted.executor_rating?.count ? (
                <span className="num mr-2 text-[11px] font-semibold text-muted">
                  ★ {accepted.executor_rating.average.toFixed(1)} ({accepted.executor_rating.count})
                </span>
              ) : (
                <span className="mr-2 text-[11px] font-normal text-muted">· منفّذ جديد</span>
              )}
            </p>
            <p className="num text-lg font-bold text-brand-700">{money(accepted.amount_piasters)}</p>
          </div>
          <p className="mt-1 text-xs text-muted">
            {etaLabel(accepted.eta_minutes)} · العروض التانية اتقفلت لما اخترت
          </p>
        </div>
      ) : null}

      {isOwner && offers.length === 0 && !accepted && !openForOffers ? (
        <p className="mt-4 rounded-xl bg-sand p-4 text-xs leading-6 text-ink-soft">
          مفيش عروض مفتوحة على الطلب ده دلوقتي.
        </p>
      ) : null}

      {isOwner && (offers.length > 0 || openForOffers) ? (
        offers.length === 0 ? (
          <div className="mt-4 space-y-3">
            <EmptyState
              title="لسه محدش قدّم عرض"
              body="المنفّذين بيشوفوا طلبك على الخريطة وفي لستة المشاوير المتاحة. لو محتاج حد بسرعة، ابعت اللينك لحد تعرفه، أو عدّل السعر."
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={shareTask}>
                {shared ? "اتنسخ اللينك" : "انسخ لينك الطلب"}
              </Button>
            </div>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {offers.map((offer) => (
              <li key={offer.id} className="rounded-xl border border-line p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="num flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-xs font-bold">
                      {offer.rank}
                    </span>
                    <div>
                      <p className="text-sm font-bold">{offer.executor_name}</p>
                      <p className="text-[11px] text-muted">
                        {etaLabel(offer.eta_minutes)}
                        {offer.executor_rating?.count
                          ? ` · ★ ${offer.executor_rating.average.toFixed(1)} (${offer.executor_rating.count})`
                          : offer.executor_history.is_new
                            ? " · منفّذ جديد"
                            : ""}
                        {offer.executor_history.completed
                          ? ` · خلّص ${offer.executor_history.completed} مشوار`
                          : ""}
                      </p>
                    </div>
                  </div>
                  {/* The price is the number this card exists for, so it holds
                      its line: "95.00 ج.م" never breaks between the amount and
                      the currency, and the note under it is allowed to wrap
                      instead. */}
                  <div className="shrink-0 text-end">
                    <p className="num whitespace-nowrap text-lg font-bold text-brand-700">
                      {money(offer.amount_piasters)}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-4 text-muted">
                      {offer.amount_piasters <= task.budget_piasters ? "في حدود ميزانيتك" : "أعلى من ميزانيتك"}
                    </p>
                  </div>
                </div>

                {offer.message ? (
                  <p className="mt-3 rounded-lg bg-sand p-3 text-xs leading-relaxed text-ink-soft">
                    {offer.message}
                  </p>
                ) : null}

                <div className="mt-3 grid grid-cols-5 gap-2">
                  {FACTOR_ORDER.map((factor) => (
                    <div key={factor} className="text-center">
                      <div className="mx-auto h-1.5 w-full overflow-hidden rounded-full bg-line">
                        <div
                          className="h-full rounded-full bg-brand-500"
                          style={{ width: `${factorPercent(offer.factors[factor] ?? 0)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[10px] text-muted">{FACTOR_LABELS[factor]}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-3">
                  {accepted && accepted.id === offer.id ? (
                    <p className="rounded-xl bg-brand-50 px-3 py-2 text-center text-xs font-bold text-brand-700">
                      العرض المختار
                    </p>
                  ) : accepted ? (
                    <p className="px-1 text-[11px] text-muted">العروض التانية اتقفلت لما اخترت.</p>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => choose(offer.id)}
                      disabled={busy || task.status !== "RECEIVING_OFFERS"}
                      className="w-full sm:w-auto"
                    >
                      اختار العرض ده
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </Card>
  );
}
