"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { money } from "@/lib/format";

type Escrow = {
  state: string;
  amount_piasters: number;
  reference: string;
  claims?: { reference: string; claimed_at: string }[];
  release_due_at?: string | null;
};

const STATE_LABELS: Record<string, string> = {
  AWAITING: "مفيش تحويل",
  CLAIMED: "العميل قال إنه حوّل",
  HELD: "الفلوس عندنا",
  RELEASED: "اتحررت للمنفّذ",
  REFUNDED: "رجعت للعميل",
};

/**
 * The staff side of the customer's money.
 *
 * These three actions existed only in the API until now: a support person could
 * not confirm a transfer, release it or send it back from the interface at all.
 * Each one records a fact somebody established outside the app, and every one
 * needs the staff member's authenticator.
 */
export function StaffMoneyPanel({ taskId }: { taskId: number }) {
  const router = useRouter();
  const [escrow, setEscrow] = useState<Escrow | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .get(`/api/v1/tasks/${taskId}/escrow/`)
      .then((data) => {
        if (alive) setEscrow(data as Escrow);
      })
      .catch(() => {
        if (alive) setEscrow(null);
      });
    return () => {
      alive = false;
    };
  }, [taskId]);

  async function act(action: "confirm" | "release" | "refund" | "void_release") {
    setError(null);
    setDone(null);
    setBusy(action);
    try {
      const next = (await api.post(`/api/v1/tasks/${taskId}/escrow/`, {
        action,
        note: note.trim(),
      })) as Escrow;
      setEscrow(next);
      setDone(
        action === "void_release"
          ? "اتصلح السجل: مفيش تحويل اتسجل على الطلب، فمفيش حاجة اتحررت، وأي مبلغ كان اتحسب للمنفّذ بيتخصم بصف جديد."
          : action === "confirm"
          ? "اتسجل إن التحويل وصل، والفلوس بقت محجوزة عندنا."
          : action === "release"
            ? "اتسجل إن الفلوس بقت للمنفّذ."
            : "اتسجل استرجاع الفلوس للعميل، وأي مبلغ كان اتحسب للمنفّذ بيتخصم منه بصف جديد في المحفظة.",
      );
      setNote("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "الإجراء مكمّلش.");
    } finally {
      setBusy(null);
    }
  }

  const state = escrow?.state ?? "AWAITING";

  return (
    <Card>
      <h2 className="text-base font-semibold text-ink">فلوس الطلب</h2>
      <p className="mt-1 text-sm text-muted">
        {STATE_LABELS[state] ?? state} · {escrow ? money(escrow.amount_piasters) : "—"}
      </p>
      {escrow?.claims?.length ? (
        <ul className="mt-2 space-y-1 text-sm text-ink-soft">
          {escrow.claims.map((claim) => (
            <li key={`${claim.reference}-${claim.claimed_at}`}>
              رقم العملية اللي العميل كتبه: <span className="font-mono">{claim.reference}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {done ? (
        <div className="mt-3">
          <Alert>{done}</Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      ) : null}

      <div className="mt-3">
        <Field label="ملاحظة (تتسجل مع الحركة)">
          <Input value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={busy !== null || state !== "CLAIMED"}
          onClick={() => act("confirm")}
        >
          {busy === "confirm" ? "بنسجّل..." : "التحويل وصل"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy !== null || state !== "HELD"}
          onClick={() => act("release")}
        >
          {busy === "release" ? "بنسجّل..." : "حرّر للمنفّذ"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy !== null || !["CLAIMED", "HELD"].includes(state)}
          onClick={() => act("refund")}
        >
          {busy === "refund" ? "بنسجّل..." : "رجّع للعميل"}
        </Button>
      </div>
      {state === "RELEASED" && escrow?.reference ? (
        <div className="mt-3 rounded-xl border border-line bg-sand/60 p-3 text-sm text-ink-soft">
          الطلب ده متسجل إنه اتحرر، وعليه رقم عملية تحويل: <span className="font-mono">{escrow.reference}</span>.
          يعني فيه تحويل اتسجل فعلًا، فمفيش تصحيح من هنا — لو الفلوس محتاجة ترجع للعميل، استخدم «رجّع للعميل»،
          ولو التحويل مش موجود أصلًا، ده يحتاج مراجعة من المسؤول قبل أي تصحيح.
        </div>
      ) : null}
      {state === "RELEASED" && !escrow?.reference ? (
        <div className="mt-3 rounded-xl border border-line bg-sand/60 p-3">
          <p className="text-sm text-ink-soft">
            الطلب ده متسجل إنه اتحرر من غير أي تحويل اتسجل عليه. لو ده مش صحيح، صحّحه هنا.
          </p>
          <Button
            type="button"
            variant="ghost"
            className="mt-2"
            disabled={busy !== null}
            onClick={() => act("void_release")}
          >
            {busy === "void_release" ? "بنصلّح..." : "صحّح السجل"}
          </Button>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-muted">
        كل زرار بيتسجل باسمك ووقت الضغط عليه، ومحتاج التحقق بخطوتين يكون مفعّل.
      </p>
    </Card>
  );
}
