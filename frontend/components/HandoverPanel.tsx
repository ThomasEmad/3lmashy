"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, EmptyState, Input, Select, Textarea } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import type { Role, Task } from "@/lib/types";

type CodeResponse = { kind: string; code: string; expires_at: string | null };
type EvidenceRow = {
  id: number;
  kind: string;
  file_reference: string;
  note: string;
  uploaded_by_name: string | null;
  created_at: string;
};

const EVIDENCE_LABELS: Record<string, string> = {
  PICKUP_PHOTO: "صورة الاستلام",
  DELIVERY_PHOTO: "صورة التسليم",
  PURCHASE_RECEIPT: "فاتورة الشراء",
  CUSTOMER_APPROVAL: "موافقة صاحب المشوار",
  OTHER: "حاجة تانية",
};

export function HandoverPanel({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const [code, setCode] = useState<CodeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [evidence, setEvidence] = useState<EvidenceRow[]>([]);
  const [kind, setKind] = useState("PICKUP_PHOTO");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const isCustomer = task.customer === userId;
  const kindNeeded =
    task.status === "GOING_TO_PICKUP" ? "PICKUP" : task.status === "IN_TRANSIT" ? "DELIVERY" : null;

  useEffect(() => {
    api
      .get(`/api/v1/tasks/${task.id}/evidence/`)
      .then((data) => setEvidence((data as EvidenceRow[]) ?? []))
      .catch(() => setEvidence([]));
  }, [task.id]);

  async function showCode() {
    if (!kindNeeded) return;
    setError(null);
    setBusy(true);
    try {
      setCode((await api.get(`/api/v1/tasks/${task.id}/codes/${kindNeeded}/`)) as CodeResponse);
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر جلب الكود.");
    } finally {
      setBusy(false);
    }
  }

  async function addEvidence(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/tasks/${task.id}/evidence/`, {
        kind,
        file_reference: reference,
        note,
      });
      const fresh = (await api.get(`/api/v1/tasks/${task.id}/evidence/`)) as EvidenceRow[];
      setEvidence(fresh ?? []);
      setReference("");
      setNote("");
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر حفظ الإثبات.");
    } finally {
      setBusy(false);
    }
  }

  const canAddEvidence = isCustomer || role === "EXECUTOR" || role === "STAFF";

  return (
    <Card>
      <h2 className="font-display text-base font-bold">الاستلام والتسليم</h2>

      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      {isCustomer && kindNeeded ? (
        <div className="mt-4 rounded-xl bg-sand p-4">
          <p className="text-sm font-bold">
            {kindNeeded === "PICKUP" ? "كود الاستلام" : "كود التسليم"}
          </p>
          <p className="mt-1 text-[11px] leading-5 text-muted">
            {kindNeeded === "PICKUP"
              ? "المنفّذ بيقوله عليك الكود ده لما يستلم الحاجة منك. متقولوش لحد تاني."
              : "المنفّذ بيقوله عليك الكود ده لما يوصّلك. متقولوش غير لما تستلم حاجتك."}
          </p>
          {code ? (
            <p className="num mt-3 text-4xl font-bold tracking-[0.35em] text-brand-700" dir="ltr">
              {code.code}
            </p>
          ) : (
            <Button className="mt-3" onClick={showCode} disabled={busy}>
              {busy ? "بنجيبه…" : "وريني الكود"}
            </Button>
          )}
        </div>
      ) : null}

      {!isCustomer && kindNeeded ? (
        <p className="mt-4 rounded-xl bg-sand p-4 text-xs leading-6 text-ink-soft">
          صاحب المشوار عنده كود {kindNeeded === "PICKUP" ? "الاستلام" : "التسليم"}. اكتبه في الخانة
          اللي فوق عشان تأكد إن الحاجة وصلت.
        </p>
      ) : null}

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-bold">الإثباتات</h3>
        <p className="mt-1 text-[11px] leading-5 text-muted">
          بنحفظ لينك أو مرجع للإثبات، مش الصورة نفسها. رفع الملفات لسه مش شغال.
        </p>

        {evidence.length === 0 ? (
          <p className="mt-3 text-xs text-muted">مفيش إثباتات على المشوار ده لسه.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {evidence.map((row) => (
              <li key={row.id} className="rounded-lg border border-line p-3 text-xs">
                <span className="font-bold">{EVIDENCE_LABELS[row.kind] ?? row.kind}</span>
                <span className="text-muted"> · {row.uploaded_by_name ?? "—"}</span>
                <p className="mt-1 break-all text-ink-soft" dir="ltr">
                  {row.file_reference}
                </p>
                {row.note ? <p className="mt-1 text-muted">{row.note}</p> : null}
              </li>
            ))}
          </ul>
        )}

        {canAddEvidence ? (
          <form onSubmit={addEvidence} className="mt-3 space-y-2">
            <Select value={kind} onChange={(event) => setKind(event.target.value)}>
              {Object.entries(EVIDENCE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="لينك الصورة أو رقم الفاتورة"
              required
              dir="ltr"
            />
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="ملاحظة (اختياري)"
              rows={2}
            />
            <Button type="submit" variant="secondary" disabled={busy || !reference}>
              {busy ? "بنحفظ…" : "ضيف إثبات"}
            </Button>
          </form>
        ) : null}
      </div>
    </Card>
  );
}
