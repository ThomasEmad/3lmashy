"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { egpToPiasters } from "@/lib/format";
import type { Task } from "@/lib/types";

const EDITABLE = ["CREATED", "PUBLISHED", "RECEIVING_OFFERS"];

//: "My budget was too low" and "I want it tomorrow after all" are both real.
//: Before anyone is chosen the customer can change the task instead of
//: cancelling and writing it again.
export function EditTaskCard({ task, userId }: { task: Task; userId: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.delivery_notes ?? "");
  const [budget, setBudget] = useState((task.budget_piasters / 100).toFixed(0));
  const [day, setDay] = useState("");
  const [hour, setHour] = useState("10");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const canEdit = task.customer === userId && EDITABLE.includes(task.status);
  if (!canEdit) return null;

  const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + index);
    return {
      value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate(),
      ).padStart(2, "0")}`,
      label: new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(date),
    };
  });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    if (egpToPiasters(budget) <= 0) {
      setError("اكتب سعر أكبر من صفر.");
      return;
    }
    const payload: Record<string, unknown> = {
      title: title.trim(),
      budget_egp: budget,
      delivery_notes: notes.trim(),
    };
    if (day) {
      const [year, month, date] = day.split("-").map(Number);
      const when = new Date(year, month - 1, date, Number(hour), 0);
      payload.scheduled_at = when.toISOString();
    }
    setBusy(true);
    try {
      await api.patch(`/api/v1/tasks/${task.id}/edit/`, payload);
      setSaved(true);
      setOpen(false);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "التعديل ماتحفظش. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold">تقدر تعدّل المشوار</h2>
          <p className="mt-1 text-xs leading-5 text-muted">
            السعر أو الميعاد أو الاسم، طول ما محدش اتختار للمشوار ده.
          </p>
        </div>
        {!open ? (
          <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
            عدّل
          </Button>
        ) : null}
      </div>

      {saved ? (
        <p className="mt-3 rounded-xl bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700">
          التعديل اتحفظ.
        </p>
      ) : null}

      {open ? (
        <form onSubmit={save} className="mt-4 space-y-3">
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Field label="اسم المشوار" htmlFor="edit-title">
            <Input id="edit-title" value={title} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Field label="قيمة المشوار للمنفّذ (ج.م)" htmlFor="edit-budget">
            <Input
              id="edit-budget"
              inputMode="decimal"
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
            />
          </Field>
          <Field label="تعليمات التسليم" htmlFor="edit-notes">
            <Textarea
              id="edit-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="الدور، الجرس، سيبها مع مين"
            />
          </Field>
          <Field label="تغيّر الميعاد؟" htmlFor="edit-day">
            <div className="space-y-2">
              <Select id="edit-day" value={day} onChange={(event) => setDay(event.target.value)}>
                <option value="">سيب الميعاد زي ما هو</option>
                {days.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              {day ? (
                <Select aria-label="الساعة" value={hour} onChange={(event) => setHour(event.target.value)}>
                  {Array.from({ length: 12 }, (_, index) => String(index + 1)).map((value) => (
                    <option key={value} value={value}>
                      الساعة {value}
                    </option>
                  ))}
                </Select>
              ) : null}
            </div>
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy} className="flex-1">
              {busy ? "بنحفظ…" : "احفظ التعديل"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
          </div>
        </form>
      ) : null}
    </Card>
  );
}
