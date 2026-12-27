"use client";

import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";

/**
 * Lifting a sign-in lock.
 *
 * Ten wrong passwords close an account for a quarter of an hour, and the first
 * thing that needed in production was a way for staff to open it for somebody
 * who proved who they are. It sits where staff look for a person: the list.
 */
export function StaffUnlockForm() {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      const data = (await api.post("/api/v1/admin/users/unlock/", { phone })) as {
        phone: string;
      };
      setDone(`اتفتح الحساب ${data.phone}. صاحب الحساب يقدر يدخل تاني دلوقتي.`);
      setPhone("");
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "الحساب مفتحش.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card p-4" onSubmit={submit}>
      <p className="text-sm font-semibold text-ink">افتح حساب مقفول</p>
      <p className="mt-1 text-xs leading-5 text-muted">
        الحساب بيتقفل بعد عشر كلمات سر غلط. لو الشخص اتأكدت من هويته، اكتب رقمه وهنفتحه.
      </p>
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
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-[180px] flex-1">
          <Field label="رقم الموبايل">
            <Input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="01xxxxxxxxx"
              inputMode="tel"
            />
          </Field>
        </div>
        <Button type="submit" disabled={busy || phone.trim().length < 8}>
          {busy ? "بنفتح..." : "افتح الحساب"}
        </Button>
      </div>
    </form>
  );
}
