"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { normalizeEgyptPhone } from "@/lib/phone";
import type { User } from "@/lib/types";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const justVerified = params.get("verified") === "1";
  const googleState = params.get("google");
  const googleNotice =
    googleState === "no_account"
      ? "الحساب ده مش مسجل عندنا لسه. سجّل برقم موبايلك الأول، وبعدها تقدر تدخل بجوجل."
      : googleState === "cancelled"
        ? "لغيت الدخول بجوجل. جرّب تاني أو ادخل بكلمة السر."
        : googleState === "suspended"
          ? "الحساب ده موقوف. كلّمنا ونشوف إيه المشكلة."
          : googleState === "email_unproven"
            ? "الإيميل ده عليه حساب عندنا من غير ما يتأكد إنه بتاعك، فمش هنوصّله بجوجل على طول. ادخل بكلمة السر، أو أكّد الإيميل الأول وبعدها ادخل بجوجل."
            : googleState === "failed"
              ? "الدخول بجوجل مكمّلش. جرّب تاني."
              : null;
  const [phone, setPhone] = useState(params.get("phone") ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const checked = normalizeEgyptPhone(phone);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    setBusy(true);
    try {
      const data = (await api.post("/api/v1/auth/login/", { phone: checked.local, password })) as
        | { user: User }
        | { totp_required: true; challenge: string };
      if ("totp_required" in data) {
        setChallenge(data.challenge);
        return;
      }
      const destination =
        data.user.role === "STAFF" ? "/staff" : data.user.role === "EXECUTOR" ? "/available" : "/tasks";
      router.push(destination);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر تسجيل الدخول. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function googleSignIn() {
    setError(null);
    try {
      const data = (await api.get("/api/v1/auth/google/start/")) as { authorize_url: string };
      window.location.href = data.authorize_url;
    } catch (caught) {
      setError(
        caught instanceof RequestFailed ? caught.message : "الدخول بجوجل مش متظبّط دلوقتي. جرّب بكلمة السر.",
      );
    }
  }

  async function submitCode(event: React.FormEvent) {
    event.preventDefault();
    if (!challenge) return;
    setError(null);
    setBusy(true);
    try {
      const data = (await api.post("/api/v1/auth/totp/verify/", { challenge, code })) as {
        user: User;
      };
      const destination =
        data.user.role === "STAFF" ? "/staff" : data.user.role === "EXECUTOR" ? "/available" : "/tasks";
      router.push(destination);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "الكود مش مظبوط. جرّب اللي في التطبيق دلوقتي.");
    } finally {
      setBusy(false);
    }
  }

  if (challenge) {
    return (
      <Card>
        <form onSubmit={submitCode} className="space-y-4">
          {error ? <Alert>{error}</Alert> : null}
          <p className="text-sm leading-6 text-ink-soft">
            افتح تطبيق المصادقة واكتب الكود اللي ظاهر دلوقتي.
          </p>
          <Field label="كود التحقق" htmlFor="totp-code">
            <Input
              id="totp-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="123456"
            />
          </Field>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "بنتأكد…" : "كمّل الدخول"}
          </Button>
        </form>
      </Card>
    );
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        {googleNotice ? <Alert>{googleNotice}</Alert> : null}
        {justVerified ? <Alert tone="success">تم تأكيد رقمك. ادخل بكلمة السر بتاعتك.</Alert> : null}
        {error ? <Alert>{error}</Alert> : null}
        <Field label="رقم الموبايل" htmlFor="phone" hint="مثال: 01012345678">
          <Input
            id="phone"
            inputMode="tel"
            autoComplete="tel"
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="01xxxxxxxxx"
          />
        </Field>
        <Field label="كلمة السر" htmlFor="password">
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "بندخل…" : "يلا ندخل"}
        </Button>
        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-line" />
          <span className="text-[11px] text-muted">أو</span>
          <span className="h-px flex-1 bg-line" />
        </div>
        <button
          type="button"
          onClick={googleSignIn}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink"
        >
          <span className="font-bold text-[#4285F4]">G</span>
          كمّل بحساب جوجل
        </button>
      </form>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <div className="container-page max-w-md">
      <div className="mb-6 mt-4 text-center">
        <h1 className="text-2xl font-bold">تسجيل الدخول</h1>
        <p className="mt-2 text-sm text-muted">ادخل برقم الموبايل وكلمة السر.</p>
      </div>
      <Suspense fallback={<Card>…</Card>}>
        <LoginForm />
      </Suspense>
      <p className="mt-5 text-center text-sm text-muted">
        <Link href="/reset" className="font-semibold text-brand-600 hover:underline">
          نسيت كلمة السر؟
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-muted">
        لسه معندكش حساب؟{" "}
        <Link href="/register" className="font-semibold text-brand-600 hover:underline">
          أنشئ حساب جديد
        </Link>
      </p>
    </div>
  );
}
