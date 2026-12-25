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
  const [phone, setPhone] = useState(params.get("phone") ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      const data = (await api.post("/api/v1/auth/login/", { phone: checked.local, password })) as {
        user: User;
      };
      const destination =
        data.user.role === "STAFF" ? "/staff" : data.user.role === "EXECUTOR" ? "/available" : "/tasks";
      router.push(destination);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر تسجيل اليلا ندخل. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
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
      </form>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <div className="container-page max-w-md">
      <div className="mb-6 mt-4 text-center">
        <h1 className="text-2xl font-bold">تسجيل اليلا ندخل</h1>
        <p className="mt-2 text-sm text-muted">ادخل برقم الموبايل وكلمة السر.</p>
      </div>
      <Suspense fallback={<Card>…</Card>}>
        <LoginForm />
      </Suspense>
      <p className="mt-5 text-center text-sm text-muted">
        لسه معندكش حساب؟{" "}
        <Link href="/register" className="font-semibold text-brand-600 hover:underline">
          أنشئ حساب جديد
        </Link>
      </p>
    </div>
  );
}
