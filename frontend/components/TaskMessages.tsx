"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Textarea } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import type { Role, Task } from "@/lib/types";
import { timeOnly } from "@/lib/format";

type TaskMessage = {
  id: number;
  sender: number;
  sender_name: string;
  sender_role: Role;
  body: string;
  created_at: string;
  mine: boolean;
};

//: How often an open conversation looks for the other side's reply. A person
//: waiting on an answer should not have to pull to refresh, and a quiet thread
//: costs one small request.
const POLL_MS = 12_000;

export function TaskMessages({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const [rows, setRows] = useState<TaskMessage[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const accepted = task.offers?.find((offer) => offer.id === task.accepted_offer);
  const isCustomer = task.customer === userId;
  const isAcceptedExecutor = accepted?.executor === userId;
  const onTask = isCustomer || isAcceptedExecutor;
  const threadOpen = Boolean(task.accepted_offer) && onTask;

  const load = useCallback(async () => {
    try {
      const data = (await api.get(`/api/v1/tasks/${task.id}/messages/`)) as TaskMessage[];
      setRows(data ?? []);
    } catch {
      // A quiet failure: the thread simply stays as it was.
    } finally {
      setLoaded(true);
    }
  }, [task.id]);

  useEffect(() => {
    if (!threadOpen) return;
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load, threadOpen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [rows.length]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text || busy) return;
    setError(null);
    setBusy(true);
    try {
      const created = (await api.post(`/api/v1/tasks/${task.id}/messages/`, { body: text })) as TaskMessage;
      setRows((current) => [...current, created]);
      setBody("");
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "الرسالة مابعتتش. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  if (!threadOpen) return null;

  return (
    <Card>
      <h2 className="font-display text-base font-bold">الكلام بينكم</h2>
      <p className="mt-1 text-xs leading-5 text-muted">
        اتفقوا هنا بدل ما تبادلوا أرقام. الكلام محفوظ مع المشوار، ولو حصل خلاف بنقراه احنا الاتنين.
      </p>

      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      <div className="mt-4 max-h-80 space-y-2 overflow-y-auto rounded-xl bg-sand/60 p-3">
        {!loaded ? (
          <div className="space-y-2" aria-hidden>
            <div className="h-9 w-3/5 animate-pulse rounded-xl bg-line/60" />
            <div className="ml-auto h-9 w-2/5 animate-pulse rounded-xl bg-line/60" />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted">
            لسه مفيش كلام. ابدأ انت — اسأل عن ميعاد الوصول أو أي تفصيلة.
          </p>
        ) : (
          rows.map((row) => (
            <div key={row.id} className={row.mine ? "flex justify-start" : "flex justify-end"}>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-6 ${
                  row.mine ? "bg-brand-600 text-white" : "border border-line bg-surface text-ink"
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{row.body}</p>
                <p className={`mt-1 text-[10px] ${row.mine ? "text-white/70" : "text-muted"}`}>
                  {row.mine ? "انت" : row.sender_name} · {timeOnly(row.created_at)}
                </p>
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="mt-3 space-y-2">
        <Textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="اكتب رسالتك… من غير أرقام تليفون أو لينكات."
          aria-label="رسالتك"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] text-muted">ممنوع تبادل أرقام أو لينكات تواصل.</p>
          <Button type="submit" disabled={busy || body.trim().length === 0}>
            {busy ? "بنبعت…" : "ابعت"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
