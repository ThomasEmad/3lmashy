"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { LocationPicker, type Pin } from "@/components/LocationPicker";
import { RequestFailed, api } from "@/lib/client";
import { egpToPiasters, money } from "@/lib/format";
import type { Category, Task } from "@/lib/types";

const LIMIT_PIASTERS = 100_000;

export function NewTaskForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [categories, setCategories] = useState<Category[]>([]);
  const [slug, setSlug] = useState(params.get("category") ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pickupPin, setPickupPin] = useState<Pin | null>(null);
  const [destinationPin, setDestinationPin] = useState<Pin | null>(null);
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledHour, setScheduledHour] = useState("10");
  const [scheduledMinute, setScheduledMinute] = useState("00");
  const [scheduledMeridiem, setScheduledMeridiem] = useState("AM");
  const [budget, setBudget] = useState("");
  const [purchase, setPurchase] = useState("");
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [error, setError] = useState<string | null>(null);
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
    const formatter = new Intl.DateTimeFormat("ar-EG", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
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
    const hour = Number(scheduledHour) % 12 + (scheduledMeridiem === "PM" ? 12 : 0);
    const date = new Date(year, month - 1, day, hour, Number(scheduledMinute));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }, [scheduledDate, scheduledHour, scheduledMinute, scheduledMeridiem]);
  const budgetPiasters = egpToPiasters(budget);
  const purchasePiasters = egpToPiasters(purchase);
  const total = budgetPiasters + purchasePiasters;
  const remaining = LIMIT_PIASTERS - total;
  const overLimit = total > LIMIT_PIASTERS;
  const ratio = Math.min(100, Math.round((total / LIMIT_PIASTERS) * 100));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!category) return;
    setError(null);
    if (!pickupPin) {
      setError("حدد مكان الاستلام على الخريطة الأول.");
      return;
    }
    if (overLimit) {
      setError("المشوار عدّى ١٠٠٠ ج.م. قلّل الميزانية أو فلوس الشراء.");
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
        category_data: categoryData,
        pickup_address: pickupPin?.address || "موقع على الخريطة",
        destination_address: destinationPin?.address || "",
        pickup_lat: pickupPin ? pickupPin.lat.toFixed(6) : null,
        pickup_lng: pickupPin ? pickupPin.lng.toFixed(6) : null,
        destination_lat: destinationPin ? destinationPin.lat.toFixed(6) : null,
        destination_lng: destinationPin ? destinationPin.lng.toFixed(6) : null,
        scheduled_at: scheduledIso,
        budget_egp: budget,
        approved_purchase_amount_egp: purchase || "0.00",
      })) as Task;
      router.push(`/tasks/${created.id}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر إنشاء الطلب. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {error ? <Alert>{error}</Alert> : null}

      <Card className="space-y-5">
        <h2 className="font-display text-base font-bold">نوع الطلب</h2>
        <Field label="نوع المشوار" htmlFor="category">
          <Select id="category" value={slug} onChange={(event) => setSlug(event.target.value)}>
            {categories.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.name_ar}
              </option>
            ))}
          </Select>
        </Field>
        {category ? <p className="text-xs text-muted">{category.description_ar}</p> : null}

        <Field label="اسم المشوار" htmlFor="title" hint="جملة قصيرة تقول محتاج إيه">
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

        <Field label="حاجات تفيد اللي هياخد المشوار" htmlFor="description">
          <Textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="مقاس، ملاحظات، وإزاي يتواصل معاك."
          />
        </Field>
      </Card>

      {category ? (
        <Card className="space-y-5">
          <h2 className="font-display text-base font-bold">بيانات {category.name_ar}</h2>
          {category.required_fields.map((field) => (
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
          ))}
        </Card>
      ) : null}

      <Card className="space-y-5">
        <h2 className="font-display text-base font-bold">المكان والميعاد</h2>
        <LocationPicker
          label="مكان الاستلام"
          hint="حرّك الدبوس على المكان اللي الحاجة موجودة فيه. العنوان بيتسجّل للعرض بس، واللي بيتحفظ هو الموقع."
          value={pickupPin}
          fallback={[30.0444, 31.2357]}
          onChange={setPickupPin}
        />
        <LocationPicker
          label="توصل فين؟"
          hint="اختياري لو المشوار مش محتاج وصول لمكان معين."
          value={destinationPin}
          fallback={pickupPin ? [pickupPin.lat, pickupPin.lng] : [30.0131, 31.2089]}
          onChange={setDestinationPin}
        />
        <Field label="محتاجه إمتى؟" htmlFor="scheduled-date" hint="اختياري — اليوم والساعة">
          <div className="space-y-2">
            <Select
              id="scheduled-date"
              value={scheduledDate}
              onChange={(event) => setScheduledDate(event.target.value)}
            >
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
                {Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0")).map(
                  (minute) => (
                    <option key={minute} value={minute}>
                      {minute} دقيقة
                    </option>
                  ),
                )}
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
            <p className="text-xs text-muted">
              {scheduledDate
                ? `الطلب مجدول: ${new Intl.DateTimeFormat("ar-EG", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(scheduledIso ?? Date.now()))}`
                : "لو سيبته فاضي، المشوار بيتنشر من غير ميعاد."}
            </p>
          </div>
        </Field>
      </Card>

      <Card className="space-y-5">
        <h2 className="font-display text-base font-bold">الميزانية</h2>
        <Field label="هتدفع كام للمنفّذ؟ (ج.م)" htmlFor="budget" hint="اللي هياخده مقابل المشوار">
          <Input
            id="budget"
            required
            inputMode="decimal"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
            placeholder="80.00"
          />
        </Field>
        <Field
          label="فلوس الشراء (ج.م)"
          htmlFor="purchase"
          hint="لو المشوار فيه شراء حاجة — اختياري"
        >
          <Input
            id="purchase"
            inputMode="decimal"
            value={purchase}
            onChange={(event) => setPurchase(event.target.value)}
            placeholder="0.00"
          />
        </Field>

        <div className="rounded-xl bg-sand p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold">تكلفة المشوار</span>
            <span className={`num font-bold ${overLimit ? "text-red-600" : "text-brand-700"}`}>
              {money(total)}
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
            <div
              className={`h-full rounded-full transition-all ${overLimit ? "bg-red-500" : "bg-brand-600"}`}
              style={{ width: `${ratio}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            {overLimit
              ? `تجاوزت الحد بـ ${money(total - LIMIT_PIASTERS)}`
              : `فاضل ${money(remaining)} لحد 1,000 ج.م`}
          </p>
          <p className="num mt-1 text-[11px] text-muted">
            بالقرش: {budgetPiasters + purchasePiasters} قرش · الحد الأقصى 100,000 قرش
          </p>
        </div>
      </Card>

      <Button type="submit" disabled={busy || overLimit} className="w-full">
        {busy ? "بننشر المشوار…" : "انشر المشوار"}
      </Button>
      <p className="pb-4 text-center text-xs text-muted">
        الطلب بيتحفظ كمسودة الأول، وبعدها تنشره بزرار واحد من صفحة الطلب.
      </p>
    </form>
  );
}
