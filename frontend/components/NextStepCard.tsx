"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { api } from "@/lib/client";
import type { Role, Task } from "@/lib/types";

type CodeResponse = { kind: string; code: string; expires_at: string | null };

//: What the customer has to do next, in one line, with the code they will be
//: asked for. The code used to live at the bottom of the page behind a button,
//: which is the worst possible place for it while someone waits at the door.
const NEXT_STEP: Record<string, { title: string; hint: string; codeKind?: "PICKUP" | "DELIVERY" }> = {
  ACCEPTED: {
    title: "المنفّذ اتختار وبيتحرك ناحيتك",
    hint: "هيتواصل معاك من هنا. لو حصل تغيير في العنوان، قوله في الرسايل.",
  },
  GOING_TO_PICKUP: {
    title: "المنفّذ في الطريق للاستلام",
    hint: "لما يوصل، هيقولك كود الاستلام اللي تحت ده. متقولوش لحد تاني.",
    codeKind: "PICKUP",
  },
  PICKED_UP: {
    title: "المنفّذ استلم الحاجة",
    hint: "خليك قريب من تليفونك، وهيبعتلك كود التسليم لما يقرب يوصل.",
  },
  IN_TRANSIT: {
    title: "المنفّذ في السكة للتسليم",
    hint: "لما يوصلك، هيقولك كود التسليم اللي تحت ده قبل ما تسلمه الحاجة.",
    codeKind: "DELIVERY",
  },
  DELIVERED: {
    title: "الحاجة وصلت",
    hint: "أكد الاستلام لو حاجتك وصلت زي ما هي، وقيّم اللي وصّلهالك تحت.",
  },
};

export function NextStepCard({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const [code, setCode] = useState<CodeResponse | null>(null);
  const step = NEXT_STEP[task.status];
  const isCustomer = task.customer === userId;

  useEffect(() => {
    if (!isCustomer || !step?.codeKind) return;
    let alive = true;
    api
      .get(`/api/v1/tasks/${task.id}/codes/${step.codeKind}/`)
      .then((data) => {
        if (alive) setCode(data as CodeResponse);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [task.id, task.status, isCustomer, step?.codeKind]);

  if (role !== "CUSTOMER" || !isCustomer || !step) return null;

  //: The clock on a delivery, in the customer's own words. Nothing closes the
  //: task automatically yet, so this says what is expected of him rather than
  //: promising a closure that does not happen.
  const deadline = task.confirm_deadline ? new Date(task.confirm_deadline) : null;
  const hoursLeft =
    deadline && !Number.isNaN(deadline.getTime())
      ? Math.ceil((deadline.getTime() - Date.now()) / 3_600_000)
      : null;
  const deadlineLine =
    task.status !== "DELIVERED" || hoursLeft === null
      ? null
      : hoursLeft > 0
        ? `المفروض تأكد الاستلام خلال ${hoursLeft} ساعة، ولو في مشكلة افتح نزاع قبل الميعاد.`
        : "ميعاد التأكيد عدّى. لو في مشكلة افتح نزاع، ولو حاجتك تمام أكد الاستلام.";

  return (
    <Card className="space-y-2">
      <p className="text-sm font-bold">{step.title}</p>
      <p className="text-xs leading-5 text-ink-soft">{step.hint}</p>
      {deadlineLine ? (
        <p className="rounded-xl bg-sand px-3 py-2 text-[11px] leading-5 text-ink-soft">{deadlineLine}</p>
      ) : null}
      {step.codeKind ? (
        code ? (
          <div className="mt-1 rounded-xl bg-sand p-3 text-center">
            <p className="text-[11px] font-bold text-muted">
              {step.codeKind === "PICKUP" ? "كود الاستلام" : "كود التسليم"}
            </p>
            <p className="num mt-1 text-3xl font-bold tracking-[0.35em] text-brand-700" dir="ltr">
              {code.code}
            </p>
          </div>
        ) : (
          <p className="mt-1 rounded-xl bg-sand p-3 text-center text-[11px] text-muted">بنجيب الكود…</p>
        )
      ) : null}
    </Card>
  );
}
