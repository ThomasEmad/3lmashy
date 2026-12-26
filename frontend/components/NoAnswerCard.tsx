"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Card } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { timeOnly } from "@/lib/format";
import type { Role, Task } from "@/lib/types";

const VISIBLE_FOR_HOURS = 2;

const FLAGGABLE = ["GOING_TO_PICKUP", "PICKED_UP", "IN_TRANSIT"];

//: The note has to agree with the status chip above it. Saying "he is waiting
//: at the pickup" under a chip that reads "on the way to the pickup" tells the
//: customer someone is standing there because of them.
const SENTENCE: Record<string, string> = {
  GOING_TO_PICKUP: "المنفّذ في الطريق للاستلام ومش لاقي رد منك",
  PICKED_UP: "المنفّذ استلم الحاجة ومش لاقي رد منك",
  IN_TRANSIT: "المنفّذ معاه الحاجة وفي السكة للتسليم ومش لاقي رد منك",
};

export function unreachableSentence(status: string): string {
  return SENTENCE[status] ?? "المنفّذ مش لاقي رد منك";
}

function within(value: string | null | undefined, minutes: number): boolean {
  if (!value) return false;
  const when = new Date(value).getTime();
  if (Number.isNaN(when)) return false;
  return Date.now() - when < minutes * 60 * 1000;
}

//: How long the note stays on the page. Long enough to cover a real pickup
//: delay, short enough that yesterday's nudge is not still shouting.
const recently = (value: string | null | undefined) =>
  within(value, VISIBLE_FOR_HOURS * 60);

//: The server refuses a second nudge inside a quarter of an hour, so the button
//: waits that long rather than disappearing for the whole two hours the note is
//: on screen.
const NUDGE_COOLDOWN_MINUTES = 15;

export function NoAnswerCard({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accepted = task.offers?.find((offer) => offer.id === task.accepted_offer);
  const isExecutor = role === "EXECUTOR" && accepted?.executor === userId;
  const canFlag = isExecutor && FLAGGABLE.includes(task.status);
  const fresh = recently(task.unreachable_flagged_at);
  const canSendAgain = !within(task.unreachable_flagged_at, NUDGE_COOLDOWN_MINUTES);

  //: A finished task has nobody to chase: the note would sit on a completed
  //: errand telling the customer to cancel something that already happened.
  if (!FLAGGABLE.includes(task.status)) return null;
  if (!canFlag && !fresh) return null;

  async function flag() {
    setError(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/tasks/${task.id}/no-answer/`, {});
      setDone(true);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر إرسال البلاغ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      {fresh ? (
        role === "CUSTOMER" ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-bold text-amber-900">
              {unreachableSentence(task.status)} الساعة {timeOnly(task.unreachable_flagged_at)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-ink-soft">
              راجع تليفونك، أو ابعتله رسالة من مربع الرسايل تحت، أو الغي المشوار لو مش هتقدر توصله.
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-sand p-4">
            <p className="text-sm font-bold">بلّغت صاحب المشوار الساعة {timeOnly(task.unreachable_flagged_at)}</p>
            <p className="mt-1 text-[11px] leading-5 text-muted">
              البلاغ وصله على الإشعارات. لو لسه مش لاقي رد، جرّب تاني بعد ربع ساعة، أو سجّل إنك مقدرتش تستلم.
            </p>
          </div>
        )
      ) : null}

      {canFlag && canSendAgain ? (
        <>
          <div>
            <h2 className="font-display text-base font-bold">
              {fresh ? "لسه مش لاقي رد؟" : "مش لاقي رد من صاحب المشوار؟"}
            </h2>
            <p className="mt-1 text-xs leading-5 text-ink-soft">
              ابعتله تنبيه من غير ما تسيب المشوار: هيوصله على الإشعارات إنك مستني، والمشوار بيفضل زي ما هو.
            </p>
          </div>
          <Button variant="secondary" onClick={flag} disabled={busy}>
            {busy ? "…" : fresh ? "لسه مش لاقي رد؟ ابعتله تاني" : "العميل مش بيرد"}
          </Button>
        </>
      ) : null}

      {error ? <Alert>{error}</Alert> : null}
    </Card>
  );
}
