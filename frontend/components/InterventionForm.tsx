"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Field, Select, Textarea } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";

const TARGETS = [
  { value: "INTERVENTION_REQUIRED", label: "محتاج تدخل مننا (وقف الطلب للمراجعة)" },
  { value: "FRAUD_REVIEW", label: "مراجعة أمان (شبهة احتيال)" },
  { value: "EXPIRED", label: "إنهاء الطلب (منتهي)" },
  //: Closing a task stuck in a state nobody can leave - a dispute with no
  //: dispute record, a delivery nobody finished. The reason goes on the record.
  { value: "CANCELLED", label: "اقفل الطلب (ملغي)" },
  { value: "COMPLETED", label: "اقفل الطلب (مكتمل)" },
];

export function InterventionForm({ taskId, disabled }: { taskId: number; disabled?: boolean }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [target, setTarget] = useState(TARGETS[0].value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const tooShort = reason.trim().length < 10;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/admin/tasks/${taskId}/intervene/`, {
        reason: reason.trim(),
        target_status: target,
      });
      setDone("تم تنفيذ التدخل، واتسجل في سجل التدقيق مع سببك والحالة قبل وبعد.");
      setReason("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر تنفيذ التدخل.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      {done ? <Alert tone="success">{done}</Alert> : null}

      <Field label="الحالة المطلوبة" htmlFor="target">
        <Select id="target" value={target} onChange={(event) => setTarget(event.target.value)}>
          {TARGETS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label="سبب التدخل (إلزامي)"
        htmlFor="reason"
        hint="10 حروف على الأقل. السبب بيتخزن زي ما هو في سجل التدقيق."
        error={reason.length > 0 && tooShort ? "السبب قصير جدًا." : undefined}
      >
        <Textarea
          id="reason"
          required
          minLength={10}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="مثال: العميل أبلغ إن الشنطة فيها محتوى ممنوع، وطلب وقف التنفيذ."
        />
      </Field>

      <div className="rounded-xl bg-sand p-3 text-[11px] leading-relaxed text-ink-soft">
        لما تضغط تنفيذ: هيتكتب صف في <span className="font-semibold">TaskStateHistory</span> بالحالة الجديدة،
        وصف في <span className="font-semibold">AuditLog</span> باسمك والسبب والحالة قبل وبعد — في نفس
        المعاملة، فلو واحدة فشلت مفيش حاجة بتتحفظ.
      </div>

      <Button type="submit" disabled={busy || tooShort || disabled} variant="danger" className="w-full">
        {busy ? "بيتنفذ…" : "تنفيذ التدخل"}
      </Button>
      {disabled ? (
        <p className="text-center text-[11px] text-muted">
          الطلب في حالة نهائية، فمش ممكن تدخل عليها من غير قرار منتج جديد.
        </p>
      ) : null}
    </form>
  );
}
