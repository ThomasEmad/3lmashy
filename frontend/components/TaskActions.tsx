"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import type { Role, Task } from "@/lib/types";

type Action = { label: string; status: string; variant?: "primary" | "secondary" | "danger" };

//: Exactly the statuses the transition table allows to reach CANCELLED. It used
//: to include GOING_TO_PICKUP, where the table refuses the move, so the button
//: was there and always failed.
const CANCELLABLE = ["CREATED", "PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "ACCEPTED"];

export function actionsFor(task: Task, role: Role, userId: number): Action[] {
  const actions: Action[] = [];
  const isOwner = task.customer === userId;

  if (role === "CUSTOMER" && isOwner) {
    if (task.status === "CREATED") actions.push({ label: "انشر المشوار", status: "PUBLISHED" });
    if (CANCELLABLE.includes(task.status)) actions.push({ label: "إلغاء المشوار", status: "CANCELLED", variant: "danger" });
    if (task.status === "DELIVERED") {
      actions.push({ label: "استلمت المشوار", status: "COMPLETED" });
    }
    // Opening a dispute is not a bare status change: it needs a reason on the
    // record, so it lives in the dispute panel instead of a button here.
  }

  if (role === "EXECUTOR") {
    if (task.status === "ACCEPTED") actions.push({ label: "أنا في السكة للاستلام", status: "GOING_TO_PICKUP" });
    if (task.status === "GOING_TO_PICKUP") {
      actions.push({ label: "استلمت الحاجة", status: "PICKED_UP" });
      actions.push({ label: "مقدرتش أستلم", status: "FAILED_DELIVERY", variant: "secondary" });
    }
    if (task.status === "PICKED_UP") {
      actions.push({ label: "في السكة للتسليم", status: "IN_TRANSIT" });
      actions.push({ label: "مقدرتش أوصّل", status: "FAILED_DELIVERY", variant: "secondary" });
    }
    if (task.status === "IN_TRANSIT") {
      actions.push({ label: "سلّمت", status: "DELIVERED" });
      actions.push({ label: "مقدرتش أوصّل", status: "FAILED_DELIVERY", variant: "secondary" });
    }
  }

  return actions;
}

export function TaskActions({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Pickup and delivery hand something over: the executor types the customer's
  // code. The button opens the field instead of firing straight away.
  const [pendingHandover, setPendingHandover] = useState<string | null>(null);
  const [handoverCode, setHandoverCode] = useState("");
  // Cancelling is the one action here that cannot be walked back, so it asks
  // first instead of firing on the same tap that opens a hand-over field.
  const [pendingCancel, setPendingCancel] = useState(false);

  const actions = actionsFor(task, role, userId);

  // Every hook runs before this line. Returning early above the two hand-over
  // hooks made React see fewer hooks after a status change and crash the page
  // with "a client-side exception has occurred" right after a successful step.
  if (actions.length === 0) return null;

  async function run(status: string) {
    if (status === "CANCELLED" && !pendingCancel) {
      setPendingCancel(true);
      return;
    }
    if ((status === "PICKED_UP" || status === "DELIVERED") && pendingHandover !== status) {
      setPendingHandover(status);
      return;
    }
    setError(null);
    setBusy(status);
    try {
      const body: Record<string, unknown> = { to_status: status };
      if (status === "PICKED_UP" || status === "DELIVERED") {
        body.code = handoverCode;
      }
      await api.post(`/api/v1/tasks/${task.id}/transitions/`, body);
      setPendingCancel(false);
      setPendingHandover(null);
      setHandoverCode("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر تنفيذ الإجراء.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      {error ? <Alert>{error}</Alert> : null}
      {pendingCancel ? (
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
          <p className="text-sm font-bold text-red-800">متأكد إنك عايز تلغي المشوار؟</p>
          <p className="mt-1 text-[11px] leading-5 text-ink-soft">
            المشوار هيتقفل، والعروض اللي جاتله مش هينفع تختار منها. لو غلطت، هتقدر تنشر مشوار جديد بنفس التفاصيل.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="danger" disabled={busy !== null} onClick={() => run("CANCELLED")}>
              {busy === "CANCELLED" ? "…" : "أيوه، الغيه"}
            </Button>
            <Button variant="secondary" onClick={() => setPendingCancel(false)}>
              سيبه زي ما هو
            </Button>
          </div>
        </div>
      ) : null}
      {pendingHandover ? (
        <div className="rounded-xl bg-sand p-4">
          <p className="text-sm font-bold">
            {pendingHandover === "PICKED_UP" ? "كود الاستلام من صاحب المشوار" : "كود التسليم من صاحب المشوار"}
          </p>
          <p className="mt-1 text-[11px] leading-5 text-muted">
            صاحب المشوار بيلاقي الكود في صفحة المشوار وبيقولك عليه. اكتبه هنا عشان نأكد إن التسليم حصل.
          </p>
          <input
            value={handoverCode}
            onChange={(event) => setHandoverCode(event.target.value)}
            inputMode="numeric"
            maxLength={6}
            placeholder="123456"
            className="num mt-3 w-full rounded-xl border border-line bg-white px-3 py-2 text-center text-lg tracking-[0.4em]"
          />
          <div className="mt-3 flex gap-2">
            <Button onClick={() => run(pendingHandover)} disabled={busy !== null || handoverCode.length < 4}>
              {busy ? "…" : "تأكيد"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPendingHandover(null);
                setHandoverCode("");
              }}
            >
              إلغاء
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button
            key={action.status}
            variant={action.variant ?? "primary"}
            disabled={busy !== null}
            onClick={() => run(action.status)}
          >
            {busy === action.status ? "…" : action.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
