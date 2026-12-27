"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";

/**
 * «نسيت كلمة السر»: a code to the address on the account, then a new password.
 *
 * Two steps, because the address has to be proved before the password changes.
 * The first answer never says whether that address has an account here, so the
 * form cannot be used to find out who is registered.
 */
export default function ResetPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function askForCode(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const data = (await api.post("/api/v1/auth/password/reset/start/", { email })) as {
        sent: boolean;
      };
      setStep("code");
      setNotice(
        data.sent
          ? "بعتنالك كود على الإيميل ده. اكتبه تحت ومعاه كلمة السر الجديدة."
          : "لو الإيميل ده عليه حساب عندنا، الكود بيوصله. لو مش وصلك حاجة، اتأكد من الإيميل أو كلّمنا.",
      );
    } catch (cause) {
      setError(cause instanceof RequestFailed ? cause.message : "مش عارفين نبعت الكود دلوقتي.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post("/api/v1/auth/password/reset/confirm/", { email, code, password });
      router.push("/login?reset=1");
    } catch (cause) {
      setError(cause instanceof RequestFailed ? cause.message : "مش عارفين نغيّر كلمة السر دلوقتي.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-md flex-col justify-center px-4 py-10">
      <Card>
        <h1 className="text-lg font-semibold text-ink">كلمة سر جديدة</h1>
        <p className="mt-1 text-sm text-muted">
          اكتب إيميلك، هنبعتلك كود عليه، وبعدها تحط كلمة سر جديدة.
        </p>

        {notice ? (
          <div className="mt-4">
            <Alert>{notice}</Alert>
          </div>
        ) : null}
        {error ? (
          <div className="mt-4">
            <Alert>{error}</Alert>
          </div>
        ) : null}

        {step === "email" ? (
          <form className="mt-4 space-y-3" onSubmit={askForCode}>
            <Field label="الإيميل">
              <Input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </Field>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "بنسجّل..." : "ابعتلي كود"}
            </Button>
          </form>
        ) : (
          <form className="mt-4 space-y-3" onSubmit={resetPassword}>
            <Field label="الكود اللي وصلك">
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                inputMode="numeric"
                required
              />
            </Field>
            <Field label="كلمة السر الجديدة">
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                required
              />
            </Field>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "بنحفظ..." : "غيّر كلمة السر"}
            </Button>
          </form>
        )}

        <p className="mt-4 text-center text-sm text-muted">
          <Link className="underline" href="/login">
            رجوع للدخول
          </Link>
        </p>
      </Card>
    </main>
  );
}
