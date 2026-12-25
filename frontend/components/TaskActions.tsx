"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import type { Role, Task } from "@/lib/types";

type Action = { label: string; status: string; variant?: "primary" | "secondary" | "danger" };

const CANCELLABLE = ["CREATED", "PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "ACCEPTED", "GOING_TO_PICKUP"];

export function actionsFor(task: Task, role: Role, userId: number): Action[] {
  const actions: Action[] = [];
  const isOwner = task.customer === userId;

  if (role === "CUSTOMER" && isOwner) {
    if (task.status === "CREATED") actions.push({ label: "انشر المشوار", status: "PUBLISHED" });
    if (CANCELLABLE.includes(task.status)) actions.push({ label: "إلغاء المشوار", status: "CANCELLED", variant: "danger" });
    if (task.status === "DELIVERED") {
      actions.push({ label: "استلمت المشوار", status: "COMPLETED" });
      actions.push({ label: "في حاجة غلط؟ افتح نزاع", status: "DISPUTED", variant: "secondary" });
    }
    if (task.status === "COMPLETED") actions.push({ label: "في حاجة غلط؟ افتح نزاع", status: "DISPUTED", variant: "secondary" });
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
  const actions = actionsFor(task, role, userId);

  if (actions.length === 0) return null;

  async function run(status: string) {
    setError(null);
    setBusy(status);
    try {
      await api.post(`/api/v1/tasks/${task.id}/transitions/`, { to_status: status });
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
