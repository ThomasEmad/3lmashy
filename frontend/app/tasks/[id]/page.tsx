import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser, getOpenTasks, getTask } from "@/lib/api";
import { StatusChip } from "@/components/StatusChip";
import { Timeline } from "@/components/Timeline";
import { NextStepCard } from "@/components/NextStepCard";
import { NoAnswerCard } from "@/components/NoAnswerCard";
import { TaskActions } from "@/components/TaskActions";
import { OffersPanel } from "@/components/OffersPanel";
import { TaskMessages } from "@/components/TaskMessages";
import { EditTaskCard } from "@/components/EditTaskCard";
import { HandoverPanel } from "@/components/HandoverPanel";
import { DisputePanel } from "@/components/DisputePanel";
import { RatingCard } from "@/components/RatingCard";
import { LiveTracking } from "@/components/LiveTracking";
import { TaskPreview } from "@/components/TaskPreview";
import { GoogleMapEmbed } from "@/components/GoogleMapEmbed";
import { EscrowPanel } from "@/components/EscrowPanel";
import { Card } from "@/components/ui";
import { dateTime, fieldValueLabel, money, STATUS_LABELS } from "@/lib/format";
import { placeLine } from "@/lib/address";

export const dynamic = "force-dynamic";

export default async function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const task = await getTask(id);
  if (!task) {
    //: The map shows every open task to everyone, so a tap on a pin can land on
    //: a task this person is not party to. That is a preview, not a 404: the
    //: API refuses the full record, and the public fields come from the list.
    const open = await getOpenTasks("?page_size=60");
    const publicCopy = open.find((candidate) => String(candidate.id) === String(id));
    if (!publicCopy) notFound();
    return <TaskPreview task={publicCopy} />;
  }

  //: Each end of the route: the place's own name when the map gave one, the
  //: street address under it. Computed once so the two lines cannot disagree.
  const fromPlace = placeLine(task.pickup_place_name, task.pickup_address);
  const toPlace =
    task.destination_address || task.destination_place_name
      ? placeLine(task.destination_place_name, task.destination_address)
      : null;

  const history = task.state_history ?? [];
  const acceptedOffer = task.offers?.find((offer) => offer.id === task.accepted_offer);
  const specLabels = new Map(
    (task.category_data_spec ?? []).map((field) => [field.key, field.label_ar]),
  );
  const categoryRows = Object.entries(task.category_data ?? {}).map(([key, value]) => ({
    key,
    label: specLabels.get(key) ?? key,
    value: fieldValueLabel(value),
  }));

  // One number is the price of the trip. Before anyone is chosen that is the
  // budget the customer set; after he accepts an offer it is the amount he
  // agreed to, everywhere on the page. The budget stays visible, but named, so
  // two numbers can never look like two prices.
  const agreedPiasters = acceptedOffer ? acceptedOffer.amount_piasters : null;
  const executorPiasters = agreedPiasters ?? task.budget_piasters ?? 0;
  const purchasePiasters = task.approved_purchase_amount_piasters ?? 0;
  const commissionPiasters = task.commission_piasters ?? 0;
  const serviceFeePiasters = task.service_fee_piasters ?? 0;
  //: The customer pays the agreed amount plus any purchase money. The site's
  //: commission comes out of the executor's side, so it is not part of this
  //: total and adding it here would charge him for it.
  const totalPiasters = executorPiasters + purchasePiasters + serviceFeePiasters;
  const netToExecutor = executorPiasters - commissionPiasters;
  const isCustomer = task.customer === user.id;
  const priceLabel =
    agreedPiasters === null
      ? isCustomer
        ? "الميزانية اللي حددتها"
        : "الميزانية اللي حددها صاحب الطلب"
      : isCustomer
        ? "سعر الطلب المتفق عليه"
        : "سعر المشوار المتفق عليه";

  //: The same number, named for whoever is reading it. "للمنفّذ" on its own
  //: read like his take-home while it is the whole price of the trip, before
  //: the site's cut - so the customer is told whose number it is, and the
  //: executor is told what it is before the deduction that follows it.
  const breakdown = [
    {
      label:
        agreedPiasters === null
          ? isCustomer
            ? "اللي بياخده المنفّذ (الميزانية)"
            : "اللي هتاخده قبل العمولة (الميزانية)"
          : isCustomer
            ? "اللي بياخده المنفّذ (المتفق عليه)"
            : "اللي هتاخده قبل العمولة (المتفق عليه)",
      value: executorPiasters,
    },
    { label: "فلوس الشراء", value: purchasePiasters },
    { label: "رسوم الخدمة", value: serviceFeePiasters },
  ];

  return (
    <div className="container-page max-w-4xl space-y-5">
      <Link href={user.role === "STAFF" ? "/staff/tasks" : "/tasks"} className="text-sm text-muted hover:text-ink">
        ← رجوع للطلبات
      </Link>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <StatusChip status={task.status} />
              <span className="text-xs text-muted">#{task.id}</span>
            </div>
            <h1 className="mt-3 break-words font-display text-2xl font-bold [overflow-wrap:anywhere]">
              {task.title}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {task.category_name_ar} · صاحب الطلب: {task.customer_name}
            </p>
          </div>
          <div className="text-end">
            <p className="text-xs text-muted">{priceLabel}</p>
            <p className="num text-xl font-bold text-brand-700">{money(totalPiasters)}</p>
            {agreedPiasters !== null && agreedPiasters !== task.budget_piasters ? (
              <>
                <p className="num mt-1 text-[11px] text-muted">
                  الميزانية كانت {money(task.budget_piasters)} · اتفقتم على {money(agreedPiasters)}
                </p>
                <p className="mt-1 max-w-[16rem] text-[11px] leading-5 text-ink-soft">
                  اللي بيمشي هو المبلغ اللي اتفقتوا عليه، مش الميزانية اللي اتكتبت الأول.
                </p>
              </>
            ) : null}
          </div>
        </div>

        {task.description ? (
          <p className="mt-4 rounded-xl bg-sand p-4 text-sm leading-relaxed text-ink-soft">{task.description}</p>
        ) : null}

        <div className="mt-5">
          <TaskActions task={task} role={user.role} userId={user.id} />
        </div>
      </Card>

      {task.delivery_notes ? (
        <Card className="space-y-1">
          <h2 className="font-display text-base font-bold">تعليمات التسليم</h2>
          <p className="whitespace-pre-line text-sm leading-6 text-ink-soft">{task.delivery_notes}</p>
          <p className="text-[11px] text-muted">{isCustomer ? "كلامك زي ما كتبته." : "كلام صاحب الطلب زي ما كتبه."}</p>
        </Card>
      ) : null}

      <NextStepCard task={task} role={user.role} userId={user.id} />
      <NoAnswerCard task={task} role={user.role} userId={user.id} />
      <OffersPanel task={task} role={user.role} userId={user.id} />
      <TaskMessages task={task} role={user.role} userId={user.id} />
      <EditTaskCard task={task} userId={user.id} />

      <LiveTracking task={task} role={user.role} userId={user.id} />

      <HandoverPanel task={task} role={user.role} userId={user.id} />

      <RatingCard task={task} role={user.role} userId={user.id} />

      <DisputePanel task={task} role={user.role} userId={user.id} />

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <h2 className="font-display text-base font-bold">{isCustomer ? "تتبع الطلب" : "تتبع المشوار"}</h2>
          <p className="mb-4 mt-1 text-xs text-muted">
            كل خطوة بتتكتب بوقتها وصاحبها، ومفيش حاجة بتتخطى.
          </p>
          <Timeline rows={history} />
        </Card>

        <div className="space-y-5">
          <Card>
            <h2 className="font-display text-base font-bold">التفاصيل</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted">الاستلام</dt>
                <dd className="mt-0.5">{fromPlace.title}</dd>
                {fromPlace.sub ? <dd className="text-xs text-muted">{fromPlace.sub}</dd> : null}
              </div>
              {task.destination_address || task.destination_place_name ? (
                <div>
                  <dt className="text-xs text-muted">الوصول</dt>
                  <dd className="mt-0.5">{toPlace?.title}</dd>
                  {toPlace?.sub ? <dd className="text-xs text-muted">{toPlace.sub}</dd> : null}
                </div>
              ) : null}
              {task.weight_kg ? (
                <div>
                  <dt className="text-xs text-muted">وزنها وحجمها</dt>
                  <dd className="mt-0.5">
                    {Number(task.weight_kg)} كجم · حجم{" "}
                    {{ SMALL: "صغير", MEDIUM: "متوسط", LARGE: "كبير" }[task.size_class ?? "SMALL"] ?? "صغير"}
                    {task.is_custom_request ? " · طلب مخصص" : ""}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-muted">محتاجه إمتى؟</dt>
                <dd className="mt-0.5">{dateTime(task.scheduled_at)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">المنفّذ</dt>
                <dd className="mt-0.5">
                  {acceptedOffer ? acceptedOffer.executor_name : isCustomer ? "لسه محدش خد الطلب" : "لسه محدش خد المشوار"}
                </dd>
              </div>
              {categoryRows.length > 0 ? (
                <div>
                  <dt className="text-xs text-muted">بيانات نوع الطلب</dt>
                  <dd className="mt-1 space-y-1">
                    {categoryRows.map((row) => (
                      <p key={row.key} className="text-xs">
                        <span className="text-muted">{row.label}: </span>
                        {row.value}
                      </p>
                    ))}
                  </dd>
                </div>
              ) : null}
            </dl>

            {/* The exact place, on Google's own map. Only where the API has
                already handed this viewer the address: for anyone else the
                coordinates it returns are the area, and a map that pins them
                would say more than the record does. */}
            {!task.location_is_approximate && task.pickup_lat != null && task.pickup_lng != null ? (
              <div className="mt-4">
                <GoogleMapEmbed
                  lat={Number(task.pickup_lat)}
                  lng={Number(task.pickup_lng)}
                  label={fromPlace.title}
                />
              </div>
            ) : null}
          </Card>

          <Card>
            <h2 className="font-display text-base font-bold">حساب القيمة</h2>
            <ul className="mt-4 space-y-2 text-sm">
              {commissionPiasters > 0 ? (
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>عمولة عالماشي على المنفّذ (بتتخصم من نصيبه)</span>
                  <span className="num">{money(commissionPiasters)}</span>
                </div>
              ) : null}
              {breakdown.map((row) => (
                <li key={row.label} className="flex items-center justify-between">
                  <span className="text-muted">{row.label}</span>
                  <span className="num">{money(row.value)}</span>
                </li>
              ))}
              <li className="flex items-center justify-between border-t border-line pt-2 font-bold">
                <span>{isCustomer ? "الإجمالي اللي هتدفعه" : "الإجمالي"}</span>
                <span className="num text-brand-700">{money(totalPiasters)}</span>
              </li>
              {!isCustomer && commissionPiasters > 0 ? (
                <li className="flex items-center justify-between border-t border-line pt-2 font-bold">
                  <span>صافي اللي هيوصلك</span>
                  <span className="num text-brand-700">{money(netToExecutor)}</span>
                </li>
              ) : null}
            </ul>
            <p className="mt-3 text-[11px] text-muted">
              الحد الأقصى لقيمة الطلب 1,000 ج.م، والقرش هو وحدة الحساب داخل النظام.
            </p>
          </Card>

          {acceptedOffer ? (
            <EscrowPanel
              taskId={task.id}
              isCustomer={isCustomer}
              isStaff={user.role === "STAFF"}
              isExecutor={acceptedOffer.executor === user.id}
              taskCompleted={task.status === "COMPLETED"}
            />
          ) : null}

          {task.fraud_review_origin || task.intervention_origin ? (
            <Card>
              <h2 className="font-display text-base font-bold">ملاحظات إدارية</h2>
              {task.intervention_origin ? (
                <p className="mt-2 text-xs text-ink-soft">
                  الطلب دخل مرحلة التدخل وهو في حالة:{" "}
                  {STATUS_LABELS[task.intervention_origin] ?? task.intervention_origin}
                </p>
              ) : null}
              {task.fraud_review_origin ? (
                <p className="mt-2 text-xs text-ink-soft">
                  الطلب تحت مراجعة الأمان، وجاي من:{" "}
                  {STATUS_LABELS[task.fraud_review_origin] ?? task.fraud_review_origin}
                </p>
              ) : null}
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
