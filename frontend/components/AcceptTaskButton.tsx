"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";

export function AcceptTaskButton({ taskId }: { taskId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/v1/tasks/${taskId}/accept/`, {});
      router.push(`/tasks/${taskId}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر استلام الطلب.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Button onClick={accept} disabled={busy} className="w-full">
        {busy ? "بيتم الاستلام…" : "استلم الطلب"}
      </Button>
      {error ? <p className="text-[11px] font-semibold text-red-600">{error}</p> : null}
    </div>
  );
}
