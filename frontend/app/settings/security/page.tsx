"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";

type Status = { enrolled: boolean; required: boolean; recovery_codes_left: number };
type Enrollment = { secret: string; otpauth_uri: string; digits: number; period: number };

export default function SecurityPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get("/api/v1/auth/totp/status/")
      .then((data) => setStatus(data as Status))
      .catch((caught) =>
        setError(caught instanceof RequestFailed ? caught.message : "تعذّر تحميل حالة الحساب."),
      );
  }, []);

  async function start() {
    setError(null);
    setBusy(true);
    try {
      const data = (await api.post("/api/v1/auth/totp/enroll/", {})) as Enrollment;
      setEnrollment(data);
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر بدء التفعيل. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const data = (await api.post("/api/v1/auth/totp/confirm/", { code })) as {
        recovery_codes: string[];
      };
      setRecoveryCodes(data.recovery_codes);
      setEnrollment(null);
      setCode("");
      setStatus({
        enrolled: true,
        required: status?.required ?? false,
        recovery_codes_left: data.recovery_codes.length,
      });
    } catch (caught) {
      setError(
        caught instanceof RequestFailed ? caught.message : "الكود مش مظبوط. جرّب اللي في التطبيق دلوقتي.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function disable(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post("/api/v1/auth/totp/disable/", { code });
      setStatus({ enrolled: false, required: status?.required ?? false, recovery_codes_left: 0 });
      setCode("");
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "مقدرناش نقفل التحقق بخطوتين.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container-page max-w-xl space-y-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">الأمان</h1>
        <Link href="/tasks" className="text-xs text-muted underline">
          رجوع
        </Link>
      </div>

      {error ? <Alert>{error}</Alert> : null}

      {status && status.required && !status.enrolled ? (
        <Alert tone="error">حساب الموظف لازم يفعّل التحقق بخطوتين قبل ما يستخدم أدوات الإدارة.</Alert>
      ) : null}

      {recoveryCodes ? (
        <Card className="space-y-3">
          <h2 className="font-display text-base font-bold">أكواد النجدة</h2>
          <p className="text-xs leading-6 text-ink-soft">
            احفظهم دلوقتي في مكان آمن. كل كود بيشتغل مرة واحدة، ولو ضاع التليفون هما اللي هيدخلوك. مش
            هيتعرضوا تاني بعد كده.
          </p>
          <ul className="grid grid-cols-2 gap-2">
            {recoveryCodes.map((item) => (
              <li key={item} className="num rounded-lg bg-sand px-3 py-2 text-center text-sm font-bold">
                {item}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {status ? (
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold">
              التحقق بخطوتين (<span dir="ltr">Google Authenticator</span>)
            </h2>
            <span
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
                status.enrolled ? "bg-brand-50 text-brand-700" : "bg-sand text-ink-soft"
              }`}
            >
              {status.enrolled ? "مفعّل" : "مش مفعّل"}
            </span>
          </div>

          {status.enrolled ? (
            <div className="space-y-3">
              <p className="text-sm text-ink-soft">
                التطبيق مربوط بحسابك. فاضل {status.recovery_codes_left} كود نجدة.
              </p>
              {status.required ? (
                <p className="rounded-xl bg-sand px-3 py-2 text-[11px] leading-5 text-ink-soft">
                  حساب الموظف مش مسموح له يقفل التحقق بخطوتين بنفسه.
                </p>
              ) : (
                <form onSubmit={disable} className="space-y-3">
                  <Field label="عشان تقفله، اكتب الكود الحالي" htmlFor="disable-code">
                    <Input
                      id="disable-code"
                      inputMode="numeric"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      placeholder="123456"
                    />
                  </Field>
                  <Button type="submit" variant="secondary" disabled={busy}>
                    اقفل التحقق بخطوتين
                  </Button>
                </form>
              )}
            </div>
          ) : enrollment ? (
            <form onSubmit={confirm} className="space-y-4">
              <p className="text-sm leading-6 text-ink-soft">
                افتح Google Authenticator أو Authy، امسح الكود ده، وبعدها اكتب اللي هيظهر في التطبيق.
              </p>
              {/* White on purpose: a scanner reads a dark-on-light QR, so this
                  is the one place on the page that is not the theme. */}
              <div className="flex justify-center rounded-2xl bg-white p-4">
                <QRCodeSVG value={enrollment.otpauth_uri} size={188} level="M" />
              </div>
              <p className="text-center text-[11px] text-muted">
                مش عارف تمسح؟ اكتب المفتاح ده في التطبيق يدوي:
                <span className="num mt-1 block break-all font-bold text-ink">{enrollment.secret}</span>
              </p>
              <Field label="الكود من التطبيق" htmlFor="confirm-code">
                <Input
                  id="confirm-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="123456"
                />
              </Field>
              <Button type="submit" disabled={busy} className="w-full">
                {busy ? "بنأكد…" : "أكد وشغّله"}
              </Button>
              <p className="text-center text-[11px] text-muted">
                مش هيتفعّل غير لما الكود يتأكد، عشان متتقفلش بره حسابك.
              </p>
            </form>
          ) : (
            <div className="space-y-3">
              <p className="text-sm leading-6 text-ink-soft">
                كود من تطبيق على تليفونك كل ما تدخل. مجاني، ومحتاجش نت ولا رسايل.
              </p>
              <Button onClick={start} disabled={busy}>
                {busy ? "بنجهّز…" : "شغّل التحقق بخطوتين"}
              </Button>
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}
