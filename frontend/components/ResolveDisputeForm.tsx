"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Select, Textarea } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";

const MIN_NOTE = 15;

export function ResolveDisputeForm({ disputeId }: { disputeId: number }) {
  const router = useRouter();
  const [outcome, setOutcome] = useState("COMPLETED");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/disputes/${disputeId}/resolve/`, { outcome, note });
      setOpen(false);
      setNote("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر قفل النزاع.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button className="mt-4" variant="secondary" onClick={() => setOpen(true)}>
        اقفل النزاع بقرار
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl border border-line p-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      <label className="block">
        <span className="mb-1 block text-xs font-bold text-ink-soft">القرار</span>
        <Select value={outcome} onChange={(event) => setOutcome(event.target.value)}>
          <option value="COMPLETED">المشوار يفضل مكتمل</option>
          <option value="CANCELLED">المشوار يتلغي</option>
        </Select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-bold text-ink-soft">السبب</span>
        <Textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="اكتب اللي بني عليه القرار، والطرفين هيشوفوه."
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || note.trim().length < MIN_NOTE}>
          {busy ? "بنقفل…" : "أكد القرار"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          إلغاء
        </Button>
      </div>
    </form>
  );
}
