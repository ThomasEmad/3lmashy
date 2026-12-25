"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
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
  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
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
      .catch(() => setError("تعذّر تحميل التصنيفات. حدّث الصفحة."));
  }, [slug]);

  const category = useMemo(() => categories.find((item) => item.slug === slug), [categories, slug]);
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
    if (overLimit) {
      setError("إجمالي قيمة الطلب أكبر من 1,000 ج.م. قلّل الميزانية أو مبلغ الشراء.");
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
        pickup_address: pickup,
        destination_address: destination,
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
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
        <Field label="التصنيف" htmlFor="category">
          <Select id="category" value={slug} onChange={(event) => setSlug(event.target.value)}>
            {categories.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.name_ar}
              </option>
            ))}
          </Select>
        </Field>
        {category ? <p className="text-xs text-muted">{category.description_ar}</p> : null}

        <Field label="عنوان الطلب" htmlFor="title" hint="جملة قصيرة توضّح المطلوب">
          <Input
            id="title"
            required
            minLength={3}
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="مثال: توصيل شنطة من وسط البلد للهرم"
          />
        </Field>

        <Field label="تفاصيل إضافية" htmlFor="description">
          <Textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="أي تفاصيل تساعد المنفّذ: مواصفات، ملاحظات، طريقة التواصل."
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
        <Field label="مكان الاستلام" htmlFor="pickup">
          <Input
            id="pickup"
            required
            value={pickup}
            onChange={(event) => setPickup(event.target.value)}
            placeholder="مثال: ١٢ شارع الجيش، القاهرة"
          />
        </Field>
        <Field label="مكان الوصول" htmlFor="destination">
          <Input
            id="destination"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            placeholder="مثال: ٥ شارع الهرم، الجيزة"
          />
        </Field>
        <Field label="ميعاد التنفيذ" htmlFor="scheduled" hint="اختياري">
          <Input
            id="scheduled"
            type="datetime-local"
            value={scheduledAt}
            onChange={(event) => setScheduledAt(event.target.value)}
          />
        </Field>
      </Card>

      <Card className="space-y-5">
        <h2 className="font-display text-base font-bold">الميزانية</h2>
        <Field label="ميزانية التنفيذ (ج.م)" htmlFor="budget" hint="اللي بتدفعه للمنفّذ مقابل تنفيذ الطلب">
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
          label="مبلغ الشراء المقدّر (ج.م)"
          htmlFor="purchase"
          hint="للطلبات اللي فيها شراء بضاعة — اختياري"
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
            <span className="font-semibold">إجمالي قيمة الطلب</span>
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
        {busy ? "بننشر الطلب…" : "أنشئ الطلب"}
      </Button>
      <p className="pb-4 text-center text-xs text-muted">
        الطلب بيتحفظ كمسودة الأول، وبعدها تنشره بزرار واحد من صفحة الطلب.
      </p>
    </form>
  );
}
