"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { money } from "@/lib/format";

type Escrow = {
  state: "AWAITING" | "CLAIMED" | "HELD" | "RELEASED" | "REFUNDED";
  amount_piasters: number;
  reference: string;
  claimed_at: string | null;
  confirmed_at: string | null;
  released_at: string | null;
  refunded_at: string | null;
  release_due_at: string | null;
  confirm_deadline: string | null;
  pay_to: string;
};

/**
 * The customer's money, in the open.
 *
 * Nothing here moves money: the customer transfers from his own InstaPay app
 * and gives the reference, staff confirm the transfer arrived, and the release
 * is the record that the executor's money is his. Every sentence says who does
 * what, because an interface that implies the platform moves money by itself is
 * a lie the customer would only discover later.
 */
export function EscrowPanel({
  taskId,
  isCustomer,
  isStaff,
  isExecutor,
  taskCompleted,
}: {
  taskId: number;
  isCustomer: boolean;
  isStaff: boolean;
  isExecutor: boolean;
  taskCompleted: boolean;
}) {
  const [escrow, setEscrow] = useState<Escrow | null>(null);
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get(`/api/v1/tasks/${taskId}/escrow/`)
      .then((data) => setEscrow(data as Escrow))
      .catch(() => setEscrow(null));
  }, [taskId]);

  async function act(action: string, body: Record<string, unknown> = {}) {
    setBusy(true);
    setError(null);
    try {
      const next = (await api.post(`/api/v1/tasks/${taskId}/escrow/`, {
        action,
        ...body,
      })) as Escrow;
      setEscrow(next);
      setReference("");
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "الإجراء ماحصلش. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  if (!escrow) return null;

  const state = escrow.state;
  const tone =
    state === "RELEASED" || state === "HELD"
      ? "bg-brand-50 text-brand-700"
      : state === "REFUNDED"
        ? "bg-sand-deep text-muted"
        : "bg-saffron-100 text-saffron-600";

  const stateLabel: Record<Escrow["state"], string> = {
    AWAITING: "لسه ما اتحولش",
    CLAIMED: "مستني تأكيد التحويل",
    HELD: "محجوز عند عالماشي",
    RELEASED: "بقى للمنفّذ",
    REFUNDED: "رجع لصاحب الطلب",
  };

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold">الدفع</h2>
          <p className="mt-1 text-[11px] leading-5 text-muted">
            الفلوس بتحوّلها انت من تطبيق إنستاباي، واحنا بنحجزها للمنفّذ لما الطلب يخلص.
          </p>
        </div>
        <span className={`chip shrink-0 ${tone}`}>{stateLabel[state]}</span>
      </div>

      <p className="num mt-3 text-lg font-bold text-brand-700">{money(escrow.amount_piasters)}</p>

      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      {state === "AWAITING" ? (
        <div className="mt-3 space-y-2">
          {escrow.pay_to ? (
            <p className="rounded-xl bg-sand px-3 py-2 text-xs leading-6 text-ink-soft">
              حوّل على <span className="num font-bold" dir="ltr">{escrow.pay_to}</span> من تطبيق
              إنستاباي، وبعدها اكتب رقم العملية هنا.
            </p>
          ) : (
            <p className="rounded-xl bg-sand px-3 py-2 text-xs leading-6 text-ink-soft">
              عنوان التحويل لسه مش متظبط عندنا. كلّمنا قبل ما تحوّل أي مبلغ.
            </p>
          )}
          {isCustomer && escrow.pay_to ? (
            <div className="flex gap-2">
              <Input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="رقم عملية التحويل"
                dir="ltr"
              />
              <Button
                type="button"
                disabled={busy || reference.trim().length < 4}
                onClick={() => void act("claim", { reference: reference.trim() })}
              >
                {busy ? "بنبعت…" : "حوّلت"}
              </Button>
            </div>
          ) : null}
          {!isCustomer ? (
            <p className="text-[11px] text-muted">
              {isExecutor ? "لما صاحب الطلب يحوّل ويأكد، هتلاقي المبلغ هنا محجوز باسمك." : ""}
            </p>
          ) : null}
        </div>
      ) : null}

      {state === "CLAIMED" ? (
        <div className="mt-3 space-y-2">
          <p className="rounded-xl bg-sand px-3 py-2 text-xs leading-6 text-ink-soft">
            {isCustomer
              ? "قلت إنك حوّلت، وبنراجع التحويل. مش محتاج تعمل حاجة تانية."
              : "صاحب الطلب بيقول إنه حوّل، وبنراجع التحويل."}
            {escrow.reference ? (
              <>
                {" "}
                رقم العملية: <span className="num" dir="ltr">{escrow.reference}</span>
              </>
            ) : null}
          </p>
          {isStaff ? (
            <Button type="button" disabled={busy} onClick={() => void act("confirm")}>
              {busy ? "بنأكد…" : "التحويل وصل"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {state === "HELD" ? (
        <div className="mt-3 space-y-2">
          <p className="rounded-xl bg-sand px-3 py-2 text-xs leading-6 text-ink-soft">
            المبلغ محجوز عندنا، وبيتحرر للمنفّذ بعد ما الطلب يخلص بمدة سماح.
            {isStaff && taskCompleted ? " تقدر تحرره من هنا لو المدة عدّت." : ""}
          </p>
          {isStaff && taskCompleted ? (
            <Button type="button" variant="secondary" disabled={busy} onClick={() => void act("release")}>
              {busy ? "بنحرر…" : "حرّر للمنفّذ"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {state === "RELEASED" ? (
        <p className="mt-3 rounded-xl bg-sand px-3 py-2 text-xs leading-6 text-ink-soft">
          المبلغ بقى للمنفّذ، وموجود في محفظته.
        </p>
      ) : null}

      {state === "REFUNDED" ? (
        <p className="mt-3 rounded-xl bg-sand px-3 py-2 text-xs leading-6 text-ink-soft">
          المبلغ رجع لصاحب الطلب.
        </p>
      ) : null}
    </Card>
  );
}
