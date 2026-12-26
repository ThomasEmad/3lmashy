"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";

const SHOW_DEV_CODE = process.env.NEXT_PUBLIC_SHOW_DEV_OTP === "1";

function VerifyForm() {
  const router = useRouter();
  const params = useSearchParams();
  const phone = params.get("phone") ?? "";
  const email = params.get("email") ?? "";
  const channel = email ? { email } : { phone };
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [devNote, setDevNote] = useState<string | null>(null);

  useEffect(() => {
    if (!SHOW_DEV_CODE || !phone) return;
    let cancelled = false;
    api
      .get(`/api/v1/auth/otp/dev-code/?phone=${encodeURIComponent(phone)}`)
      .then((data) => {
        if (!cancelled) setDevCode((data as { code: string }).code);
      })
      .catch(() => {
        if (!cancelled) setDevNote("لسه مفيش كود — حدّث الصفحة بعد لحظات.");
      });
    return () => {
      cancelled = true;
    };
  }, [phone]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post("/api/v1/auth/otp/verify/", {
        ...channel,
        purpose: "REGISTRATION",
        code,
      });
      router.push(`/login?verified=1&phone=${encodeURIComponent(phone)}`);
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر التحقق. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        {error ? <Alert>{error}</Alert> : null}
        <p className="text-sm text-ink-soft">
          بعتنا كود تأكيد على{" "}
          <span dir="ltr" className="num font-semibold">
            {email || phone || "رقمك"}
          </span>
          . اكتبه تحت.
        </p>
        {SHOW_DEV_CODE ? (
          <Alert tone="info">
            <span className="block text-xs font-semibold text-brand-700">بيئة تطوير فقط</span>
            {devCode ? (
              <span className="mt-1 block">
                كود التطوير الحالي:{" "}
                <span className="num text-base font-bold tracking-widest">{devCode}</span>
              </span>
            ) : (
              <span className="mt-1 block text-xs">{devNote ?? "بنجيب الكود من السيرفر…"}</span>
            )}
          </Alert>
        ) : null}
        <Field label="كود التأكيد" htmlFor="code">
          <Input
            id="code"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={8}
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="num text-center text-lg tracking-[0.4em]"
            placeholder="••••••"
          />
        </Field>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "بيتحقق…" : "تأكيد الرقم"}
        </Button>
      </form>
    </Card>
  );
}

export default function VerifyPage() {
  return (
    <div className="container-page max-w-md">
      <div className="mb-6 mt-4 text-center">
        <h1 className="text-2xl font-bold">تأكيد رقم الموبايل</h1>
        <p className="mt-2 text-sm text-muted">خطوة أخيرة قبل ما تنشر طلبك.</p>
      </div>
      <Suspense fallback={<Card>…</Card>}>
        <VerifyForm />
      </Suspense>
    </div>
  );
}
