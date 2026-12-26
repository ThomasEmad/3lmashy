"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Textarea } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import type { Role, Task } from "@/lib/types";

type RatingRow = {
  id: number;
  rater: number;
  rater_name: string | null;
  ratee: number;
  ratee_name: string | null;
  score: number;
  comment: string;
  created_at: string;
};

const STARS = [5, 4, 3, 2, 1];

export function RatingCard({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const router = useRouter();
  const [rows, setRows] = useState<RatingRow[]>([]);
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const accepted = task.offers?.find((offer) => offer.id === task.accepted_offer);
  const onTask = task.customer === userId || accepted?.executor === userId;
  const mine = rows.find((row) => row.rater === userId);
  const aboutMe = rows.filter((row) => row.ratee === userId);

  useEffect(() => {
    if (!onTask) return;
    api
      .get(`/api/v1/tasks/${task.id}/ratings/`)
      .then((data) => setRows((data as RatingRow[]) ?? []))
      .catch(() => setRows([]));
  }, [task.id, onTask]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post(`/api/v1/tasks/${task.id}/ratings/`, { score, comment });
      const fresh = (await api.get(`/api/v1/tasks/${task.id}/ratings/`)) as RatingRow[];
      setRows(fresh ?? []);
      setOpen(false);
      setComment("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر حفظ التقييم.");
    } finally {
      setBusy(false);
    }
  }

  if (!onTask || task.status !== "COMPLETED") return null;

  const other = task.customer === userId ? accepted?.executor_name ?? "المنفّذ" : "صاحب المشوار";

  return (
    <Card>
      <h2 className="font-display text-base font-bold">التقييم</h2>
      <p className="mt-1 text-xs leading-5 text-muted">
        المشوار خلص. قولنا عملت إيه مع {other} — كلامك بيساعد الناس تختار.
      </p>

      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      {mine ? (
        <div className="mt-4 rounded-xl bg-sand p-4">
          <p className="text-xs font-bold text-ink-soft">تقييمك</p>
          <p className="num mt-1 text-lg font-bold text-brand-700">{"★".repeat(mine.score)}</p>
          {mine.comment ? <p className="mt-1 text-sm leading-6 text-ink-soft">{mine.comment}</p> : null}
        </div>
      ) : open ? (
        <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl bg-sand p-4">
          <div>
            <span className="mb-1 block text-xs font-bold text-ink-soft">كام من خمسة؟</span>
            <div className="flex gap-1">
              {STARS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setScore(value)}
                  aria-label={`${value}`}
                  className={`num h-10 w-10 rounded-xl border text-sm font-bold ${
                    score === value
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-line bg-white text-ink-soft"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
          <Textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="حاجة تحب تقولها؟ (اختياري)"
          />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? "بنسجّل…" : "سجّل التقييم"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
          </div>
        </form>
      ) : (
        <Button className="mt-4" onClick={() => setOpen(true)}>
          قيّم {other}
        </Button>
      )}

      {aboutMe.length > 0 ? (
        <div className="mt-4 rounded-xl border border-line p-4">
          <p className="text-xs font-bold text-ink-soft">اللي اتقال عليك</p>
          {aboutMe.map((row) => (
            <div key={row.id} className="mt-2">
              <p className="num text-sm font-bold text-brand-700">{"★".repeat(row.score)}</p>
              {row.comment ? <p className="mt-1 text-sm leading-6 text-ink-soft">{row.comment}</p> : null}
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}
