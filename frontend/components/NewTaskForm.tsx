"use client";

import Link from "next/link";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { LocationPicker, type Pin } from "@/components/LocationPicker";
import { RequestFailed, api } from "@/lib/client";
import { egpToPiasters, money } from "@/lib/format";
import type { Category, Task } from "@/lib/types";

const LIMIT_PIASTERS = 100_000;

/**
 * Publishing a task asks only what publishing needs: what kind, what it is,
 * where it starts, where it ends, and what it pays. Everything else lives
 * behind one optional section so the common errand is three taps and a number.
 */
type SuggestionFactor = {
  code: "base" | "distance" | "weight" | "size" | "custom";
  detail: number | string;
  amount_piasters?: number;
  multiplier?: number;
};

type Suggestion = {
  suggested_piasters: number | null;
  exact_piasters?: number | null;
  distance_km: number | null;
  factors: SuggestionFactor[];
  reason: string;
};

//: The owner's bands, half-open: 5 belongs to متوسط, 12 to تقيل.
const BANDS = [
  { upper: 5, label: "صغير", hint: "ورق، ظرف، مفتاح" },
  { upper: 12, label: "متوسط", hint: "شنطة صغيرة، أكل" },
  { upper: 20, label: "تقيل", hint: "شنطة كبيرة، جهاز" },
];

const SIZES: { value: "SMALL" | "MEDIUM" | "LARGE"; label: string }[] = [
  { value: "SMALL", label: "صغير" },
  { value: "MEDIUM", label: "متوسط" },
  { value: "LARGE", label: "كبير" },
];

function bandFor(kg: number) {
  return BANDS.find((band) => kg < band.upper) ?? null;
}

export function NewTaskForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [categories, setCategories] = useState<Category[]>([]);
  const [slug, setSlug] = useState(params.get("category") ?? "");
  const [title, setTitle] = useState("");
  const [pickupPin, setPickupPin] = useState<Pin | null>(null);
  const [destinationPin, setDestinationPin] = useState<Pin | null>(null);
  const [budget, setBudget] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [size, setSize] = useState<"SMALL" | "MEDIUM" | "LARGE">("SMALL");
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [suggestionUsed, setSuggestionUsed] = useState(false);
  const [description, setDescription] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [purchase, setPurchase] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledHour, setScheduledHour] = useState("10");
  const [scheduledMinute, setScheduledMinute] = useState("00");
  const [scheduledMeridiem, setScheduledMeridiem] = useState("AM");
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [error, setError] = useState<string | null>(null);
  // A Google account can browse without a number; posting is where we ask.
  const [needsPhone, setNeedsPhone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get("/api/v1/categories/")
      .then((data) => {
        const list = data as Category[];
        setCategories(list);
        if (!slug && list.length > 0) setSlug(list[0].slug);
      })
      .catch(() => setError("تعذّر تحميل أنواع المشاوير. حدّث الصفحة."));
  }, [slug]);

  const category = useMemo(() => categories.find((item) => item.slug === slug), [categories, slug]);

  const dayOptions = useMemo(() => {
    const formatter = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Array.from({ length: 30 }, (_, index) => {
      const day = new Date(today);
      day.setDate(today.getDate() + index);
      const value = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(
        day.getDate(),
      ).padStart(2, "0")}`;
      const prefix = index === 0 ? "اليوم — " : index === 1 ? "غدًا — " : "";
      return { value, label: `${prefix}${formatter.format(day)}` };
    });
  }, []);

  const scheduledIso = useMemo(() => {
    if (!scheduledDate) return null;
    const [year, month, day] = scheduledDate.split("-").map(Number);
    const hour = (Number(scheduledHour) % 12) + (scheduledMeridiem === "PM" ? 12 : 0);
    const date = new Date(year, month - 1, day, hour, Number(scheduledMinute));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }, [scheduledDate, scheduledHour, scheduledMinute, scheduledMeridiem]);

  useEffect(() => {
    if (!pickupPin || !destinationPin) {
      setSuggestion(null);
      return;
    }
    let cancelled = false;
    const query = new URLSearchParams({
      pickup_lat: String(pickupPin.lat),
      pickup_lng: String(pickupPin.lng),
      destination_lat: String(destinationPin.lat),
      destination_lng: String(destinationPin.lng),
      weight_kg: weightKg,
      size,
      pickup_address: pickupPin.address,
      destination_address: destinationPin.address,
    });
    if (scheduledIso) query.set("scheduled_at", scheduledIso);
    api
      .get(`/api/v1/pricing/suggestion/?${query.toString()}`)
      .then((data) => {
        if (!cancelled) setSuggestion(data as Suggestion);
      })
      .catch(() => {
        if (!cancelled) setSuggestion(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pickupPin, destinationPin, weightKg, size, scheduledIso]);

  const weightValue = Number(weightKg.replace(",", "."));
  const weightBand = Number.isFinite(weightValue) && weightValue > 0 ? bandFor(weightValue) : null;
  const isCustom = Number.isFinite(weightValue) && weightValue > 20;
  const weightMultiplier = !Number.isFinite(weightValue)
    ? "—"
    : weightValue < 5
      ? "1.0"
      : weightValue < 12
        ? "1.25"
        : "1.5";
  const sizeMultiplier = size === "SMALL" ? "1.0" : size === "MEDIUM" ? "1.25" : "1.5";

  const budgetPiasters = egpToPiasters(budget);
  const purchasePiasters = egpToPiasters(purchase);
  const total = budgetPiasters + purchasePiasters;
  const overLimit = total > LIMIT_PIASTERS;
  const ratio = Math.min(100, Math.round((total / LIMIT_PIASTERS) * 100));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!category) return;
    setError(null);
    if (title.trim().length < 3) {
      setError("اكتب اسم الطلب الأول.");
      return;
    }
    if (!pickupPin) {
      setError("حدد مكان الاستلام — دوس على الخريطة أو على «مكاني».");
      return;
    }
    if (!destinationPin) {
      setError("حدد مكان التوصيل — دوس على الخريطة أو على «مكاني».");
      return;
    }
    if (budgetPiasters <= 0) {
      setError("اكتب اللي هتدفعه للمنفّذ.");
      return;
    }
    if (overLimit) {
      setError("الطلب عدّى 1000 ج.م. قلّل الميزانية أو فلوس الشراء.");
      return;
    }
    setBusy(true);
    try {
      const categoryData: Record<string, unknown> = {};
      for (const field of category.required_fields) {
        const value = values[field.key];
        if (field.type === "boolean") categoryData[field.key] = Boolean(value);
        else if (typeof value === "string" && value.trim() !== "") categoryData[field.key] = value.trim();
      }
      const created = (await api.post("/api/v1/tasks/", {
        category: category.id,
        title,
        description,
        delivery_notes: deliveryNotes,
        category_data: categoryData,
        pickup_address: pickupPin.address || "موقع على الخريطة",
        destination_address: destinationPin?.address || "",
        pickup_place_name: pickupPin.place ?? "",
        destination_place_name: destinationPin?.place ?? "",
        pickup_lat: pickupPin.lat.toFixed(6),
        pickup_lng: pickupPin.lng.toFixed(6),
        destination_lat: destinationPin ? destinationPin.lat.toFixed(6) : null,
        destination_lng: destinationPin ? destinationPin.lng.toFixed(6) : null,
        scheduled_at: scheduledIso,
        weight_kg: weightKg,
        size_class: size,
        budget_egp: budget,
        approved_purchase_amount_egp: purchase || "0.00",
      })) as Task;
      // The form says "publish", so it publishes. Saving a draft and asking the
      // customer to press publish again on the next screen was one tap too many.
      await api.post(`/api/v1/tasks/${created.id}/publish/`, {});
      router.push(`/tasks/${created.id}`);
      router.refresh();
    } catch (caught) {
      if (caught instanceof RequestFailed && caught.code === "phone_required") {
        setNeedsPhone(true);
        setError(null);
        setBusy(false);
        return;
      }
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر إنشاء الطلب. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  if (needsPhone) {
    return (
      <Card>
        <h2 className="font-display text-lg font-bold">محتاجين رقم موبايل الأول</h2>
        <p className="mt-2 text-sm leading-6 text-ink-soft">
          تقدر تتفرج على الخريطة والمشاوير من غير رقم. بس عشان تطلب، لازم يكون على حسابك رقم
          نوصل بيه الطرف التاني.
        </p>
        <Link href="/settings/phone" className="mt-4 inline-block">
          <Button type="button">ضيف رقمي</Button>
        </Link>
        <button
          type="button"
          onClick={() => setNeedsPhone(false)}
          className="mt-3 block text-xs text-muted hover:text-ink"
        >
          رجوع للتفاصيل
        </button>
      </Card>
    );
  }

  type CategoryFieldDef = NonNullable<typeof category>["required_fields"][number];
  const renderCategoryField = (field: CategoryFieldDef) => (
    <Field key={field.key} label={`${field.label_ar}${field.required ? " *" : ""}`} htmlFor={field.key}>
      {field.type === "boolean" ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            id={field.key}
            type="checkbox"
            className="h-4 w-4 rounded border-line"
            checked={Boolean(values[field.key])}
            onChange={(event) =>
              setValues((current) => ({ ...current, [field.key]: event.target.checked }))
            }
          />
          أيوه
        </label>
      ) : field.type === "long_text" ? (
        <Textarea
          id={field.key}
          required={field.required}
          maxLength={field.max_length}
          value={String(values[field.key] ?? "")}
          onChange={(event) =>
            setValues((current) => ({ ...current, [field.key]: event.target.value }))
          }
        />
      ) : (
        <Input
          id={field.key}
          required={field.required}
          maxLength={field.max_length}
          inputMode={field.type === "integer" || field.type === "number" ? "numeric" : "text"}
          value={String(values[field.key] ?? "")}
          onChange={(event) =>
            setValues((current) => ({ ...current, [field.key]: event.target.value }))
          }
        />
      )}
    </Field>
  );
  // A required field inside a collapsed "optional" section is a dead end: the
  // browser refuses to submit and points at something the customer cannot see.
  const requiredCategoryFields = (category?.required_fields ?? []).filter((field) => field.required);
  const optionalCategoryFields = (category?.required_fields ?? []).filter((field) => !field.required);

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}

      <Card className="space-y-4">
        <h2 className="font-display text-base font-bold">إيه نوع الطلب؟</h2>
        <div className="grid grid-cols-2 gap-2">
          {categories.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSlug(item.slug)}
              aria-pressed={slug === item.slug}
              className={`rounded-2xl border px-3 py-3 text-sm font-semibold transition ${
                slug === item.slug
                  ? "border-brand-600 bg-brand-50 text-brand-700"
                  : "border-line bg-surface text-ink-soft"
              }`}
            >
              {item.name_ar}
            </button>
          ))}
        </div>

        <Field label="اسم الطلب" htmlFor="title">
          <Input
            id="title"
            required
            minLength={3}
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="مثال: شنطة من وسط البلد للهرم"
          />
        </Field>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-display text-base font-bold">منين وفين؟</h2>
        <LocationPicker
          label="مكان الاستلام"
          hint="افتح الخريطة، حرّكها والدبوس في النص هو المكان."
          value={pickupPin}
          onChange={setPickupPin}
        />
        <LocationPicker
          label="توصل فين؟"
          hint="اختار المكان اللي الحاجة توصل له."
          value={destinationPin}
          onChange={setDestinationPin}
          onClear={() => setDestinationPin(null)}
        />
      </Card>

      <Card className="space-y-4">
        <h2 className="font-display text-base font-bold">وزن الحاجة كام؟</h2>
        <p className="text-xs leading-5 text-muted">
          الوزن بيفرق في السعر: شنطة تقيلة مش زي ظرف. لحد 5 كيلو صغير، من 5 لـ12 متوسط، من 12 لـ20 تقيل.
        </p>
        <Field label="الوزن بالكيلو" htmlFor="weight">
          <Input
            id="weight"
            required
            inputMode="decimal"
            value={weightKg}
            onChange={(event) => setWeightKg(event.target.value)}
            placeholder="3"
          />
        </Field>
        {weightBand ? (
          <p className="rounded-xl bg-sand p-3 text-xs leading-6 text-ink-soft">
            الوزن ده <span className="font-bold">{Number(weightKg)} كجم</span> ·{" "}
            <span className="font-bold">{weightBand.label}</span> — {weightBand.hint}
          </p>
        ) : null}
        <div>
          <span className="mb-1 block text-xs font-bold text-ink-soft">حجمها إيه؟</span>
          <div className="grid grid-cols-3 gap-2">
            {SIZES.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setSize(option.value)}
                aria-pressed={size === option.value}
                className={`rounded-2xl border px-2 py-2.5 text-center text-sm font-bold transition ${
                  size === option.value
                    ? "border-brand-600 bg-brand-50 text-brand-700"
                    : "border-line bg-surface text-ink-soft"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        {isCustom ? (
          <Alert>
            فوق 20 كيلو بنعمله طلب مخصص بسعر أعلى، والسعر بيتحسب على الوزن اللي كتبته. تقدر تكمّل عادي.
          </Alert>
        ) : null}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-base font-bold">محتاجه إمتى؟</h2>
        <p className="text-xs leading-5 text-ink-soft">
          سيبها فاضية لو محتاجه دلوقتي، أو اختار يوم وساعة لو بعدين.
        </p>
      <Field label="الميعاد" htmlFor="scheduled-date">
          <div className="space-y-2">
            <Select id="scheduled-date" value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)}>
              <option value="">من غير ميعاد محدد</option>
              {dayOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <div className="grid grid-cols-3 gap-2">
              <Select
                aria-label="الساعة"
                value={scheduledHour}
                disabled={!scheduledDate}
                onChange={(event) => setScheduledHour(event.target.value)}
              >
                {Array.from({ length: 12 }, (_, index) => String(index + 1)).map((hour) => (
                  <option key={hour} value={hour}>
                    الساعة {hour}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="الدقيقة"
                value={scheduledMinute}
                disabled={!scheduledDate}
                onChange={(event) => setScheduledMinute(event.target.value)}
              >
                {Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0")).map((minute) => (
                  <option key={minute} value={minute}>
                    {minute} دقيقة
                  </option>
                ))}
              </Select>
              <Select
                aria-label="صباحًا أم مساءً"
                value={scheduledMeridiem}
                disabled={!scheduledDate}
                onChange={(event) => setScheduledMeridiem(event.target.value)}
              >
                <option value="AM">صباحًا</option>
                <option value="PM">مساءً</option>
              </Select>
            </div>
          </div>
        </Field>
      </Card>

      {requiredCategoryFields.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-display text-base font-bold">بيانات {category?.name_ar}</h2>
          {requiredCategoryFields.map(renderCategoryField)}
        </Card>
      ) : null}

      <Card className="space-y-4">
        <h2 className="font-display text-base font-bold">هتدفع كام؟</h2>
        {suggestion && suggestion.reason === "by_agreement" ? (
          <div className="rounded-xl border border-line bg-sand p-4">
            <p className="text-xs font-bold text-ink-soft">السعر بالاتفاق</p>
            <p className="mt-1 text-[11px] leading-6 text-ink-soft">
              الطلب ده بين محافظتين وطويل، أو أطول من 50 كم، فمفيش سعر مقترح مننا. اكتب اللي
              يناسبك، واتفق مع المنفّذ على الرقم قبل ما يبدأ.
            </p>
          </div>
        ) : null}

        {suggestion && suggestion.suggested_piasters ? (() => {
          const baseAmount =
            suggestion.factors.find((item) => item.code === "base")?.amount_piasters ?? 1_500;
          const distanceAmount =
            suggestion.factors.find((item) => item.code === "distance")?.amount_piasters ?? 0;
          return (
          <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4">
            <p className="text-xs font-bold text-brand-700">السعر المقترح</p>
            <p className="num mt-1 text-2xl font-bold text-brand-700">
              {money(suggestion.suggested_piasters)}
            </p>
            <p className="mt-1 text-xs text-ink-soft">
              {suggestion.distance_km} كم
              {(suggestion as { distance_source?: string }).distance_source === "straight" ? " (خط مستقيم)" : ""}
              {" · "}
              {Number(weightKg) > 0 ? `${Number(weightKg)} كجم · ` : ""}
              وزن {isCustom ? "مخصص" : (bandFor(Number(weightKg))?.label ?? "—")}
              {" · "}حجم {SIZES.find((item) => item.value === size)?.label}
            </p>
            <ul className="mt-2 space-y-1 text-[11px] leading-5 text-ink-soft">
              {/* The two amounts come from the server, not from the distance on
                  screen: that distance is rounded to one decimal, and rebuilding
                  the sum from it made the card disagree with its own headline. */}
              <li className="num">
                ({money(baseAmount)} + {money(distanceAmount)}) = {money(baseAmount + distanceAmount)}
              </li>
              <li>
                × معامل الوزن {weightMultiplier} — وزن {isCustom ? "مخصص" : bandFor(Number(weightKg))?.label}
                {Number(weightKg) > 0 ? ` (${Number(weightKg)} كجم)` : ""}
              </li>
              <li>× معامل الحجم {sizeMultiplier} — حجم {SIZES.find((item) => item.value === size)?.label}</li>
              {suggestion.exact_piasters != null &&
              suggestion.exact_piasters !== suggestion.suggested_piasters ? (
                <li className="num">
                  الحساب بيطلع {money(suggestion.exact_piasters)}، وبنقرّبه لأقرب جنيه ={" "}
                  {money(suggestion.suggested_piasters!)}
                </li>
              ) : null}
              {(suggestion as { custom_request?: boolean }).custom_request ? (
                <li>طلب مخصص: نفس الحساب بمعامل الوزن التقيل، من غير أي زيادة كمان.</li>
              ) : null}
              <li className="text-muted">
                السعر ده اقتراح: عدّله زي ما تحب، ومش بيتغيّر لو انت كتبت رقم.
              </li>
            </ul>
            <Button
              type="button"
              variant="secondary"
              className="mt-3"
              onClick={() => {
                setBudget((suggestion.suggested_piasters! / 100).toFixed(0));
                setSuggestionUsed(true);
              }}
            >
              {suggestionUsed ? "حطينا السعر ده، عدّله لو عايز" : "استخدم السعر المقترح"}
            </Button>
          </div>
          );
        })() : (
          <p className="rounded-xl bg-sand p-3 text-[11px] leading-5 text-muted">
            حدد مكان الاستلام والوصول على الخريطة، وهنحسبلك سعر مقترح تقدر تعدّله.
          </p>
        )}
        <Field label="قيمة الطلب للمنفّذ (ج.م)" htmlFor="budget">
          <Input
            id="budget"
            required
            inputMode="decimal"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
            placeholder="80"
            className="text-lg font-bold"
          />
        </Field>
        <div className="rounded-xl bg-sand p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">الإجمالي مع فلوس الشراء</span>
            <span className={`num font-bold ${overLimit ? "text-red-600" : "text-brand-700"}`}>
              {money(total)}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
            <div
              className={`h-full rounded-full transition-all ${overLimit ? "bg-red-500" : "bg-brand-600"}`}
              style={{ width: `${ratio}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-muted">
            {overLimit ? "عدّيت حد 1000 ج.م" : "الحد الأقصى للطلب 1000 ج.م"}
          </p>
        </div>
      </Card>

      <details className="card p-0">
        <summary className="cursor-pointer list-none px-5 py-4 text-sm font-bold">
          تفاصيل إضافية <span className="font-normal text-muted">(اختياري)</span>
        </summary>
        <div className="space-y-4 border-t border-line px-5 py-4">
          <Field label="تعليمات التسليم" htmlFor="delivery-notes">
            <Textarea
              id="delivery-notes"
              value={deliveryNotes}
              onChange={(event) => setDeliveryNotes(event.target.value)}
              placeholder="الدور، الجرس، سيبها مع مين، أو اتصل قبل ما تطلع"
            />
          </Field>

          <Field label="حاجات تفيد اللي هينفّذ الطلب" htmlFor="description">
            <Textarea
              id="description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="مقاس، ملاحظات، أي حاجة تسهّل الطلب"
            />
          </Field>
          <p className="rounded-xl bg-sand px-3 py-2 text-[11px] leading-5 text-ink-soft">
            متحطش رقم تليفون أو يوزر نيم. التواصل والاتفاق بيحصل جوه عالماشي عشان حقك محفوظ.
          </p>

          <Field label="فلوس شراء حاجة؟ (ج.م)" htmlFor="purchase">
            <Input
              id="purchase"
              inputMode="decimal"
              value={purchase}
              onChange={(event) => setPurchase(event.target.value)}
              placeholder="0"
            />
          </Field>

          {optionalCategoryFields.length > 0 ? (
            <div className="space-y-3">
              <p className="text-xs font-bold text-muted">بيانات {category?.name_ar}</p>
              {optionalCategoryFields.map(renderCategoryField)}
            </div>
          ) : null}
        </div>
      </details>

      <Button type="submit" disabled={busy || overLimit} className="w-full py-3 text-base">
        {busy ? "بنطلب…" : "اطلب"}
      </Button>
      <p className="pb-4 text-center text-xs text-muted">
        لما تدوس اطلب، الطلب بيطلع للمنفّذين على طول، وتلاقيه في طلباتي.
      </p>
    </form>
  );
}
