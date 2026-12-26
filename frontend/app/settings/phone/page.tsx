"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { normalizeEgyptPhone } from "@/lib/phone";

type Me = { id: number; phone: string | null; email: string | null };
type Sent = { sent_to: string; channel: string; confirmation: string; expires_in_seconds: number };

export default function PhonePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get("/api/v1/auth/me/")
      .then((data) => setMe(data as Me))
      .catch(() => setError("تعذّر تحميل بيانات الحساب. حدّث الصفحة."));
  }, []);

  async function sendCode(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const checked = normalizeEgyptPhone(phone);
      if (!checked.ok) {
        setError(checked.message);
        setBusy(false);
        return;
      }
      const data = (await api.post("/api/v1/auth/phone/", { phone: checked.local })) as Sent;
      setSent(data);
      setPhone(checked.local);
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر إرسال الكود. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post("/api/v1/auth/phone/confirm/", { phone, code });
      setDone(true);
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "الكود مش مظبوط. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container-page max-w-xl space-y-5">
      <Link href="/settings/security" className="text-sm text-muted hover:text-ink">
        ← رجوع للأمان
      </Link>

      <Card>
        <h1 className="font-display text-xl font-bold">رقم الموبايل</h1>
        <p className="mt-1 text-sm text-muted">
          الرقم هو اللي الطرف التاني بيوصلك بيه. محتاجينه بس لما تنشر مشوار أو تاخد واحد — مش عشان تتفرج.
        </p>

        {me?.phone ? (
          <div className="mt-4 rounded-xl bg-sand p-4">
            <p className="text-xs text-muted">الرقم المسجل</p>
            <p className="mt-1 text-lg font-bold">
              {/* The number is Latin digits with a leading +, so it gets its own
                  direction or the + jumps to the other side of the number. */}
              <span dir="ltr" className="num">
                {me.phone}
              </span>
            </p>
            <p className="mt-1 text-[11px] leading-5 text-muted">
              الرقم متسجل، واتأكد إنه بتاعك عن طريق الإيميل — مش برسالة على الخط نفسه.
            </p>
          </div>
        ) : null}

        {error ? (
          <div className="mt-4">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}

        {done ? (
          <div className="mt-4">
            <Alert tone="success">
              تم. الرقم اتضاف لحسابك، وأكدناه عن طريق الإيميل. دلوقتي تقدر تنشر وتاخد مشاورير.
            </Alert>
            <Link href="/tasks" className="mt-3 inline-block text-sm font-bold text-brand-700 hover:underline">
              روح لمشاويري
            </Link>
          </div>
        ) : sent ? (
          <form onSubmit={confirm} className="mt-4 space-y-3">
            <p className="text-sm text-ink-soft">
              بعتنا كود على{" "}
              <span dir="ltr" className="font-semibold">
                {sent.sent_to}
              </span>
              . اكتبه تحت عشان نأكد الرقم.
            </p>
            <Field label="الكود" htmlFor="code" hint="6 أرقام، صالح 5 دقايق">
              <Input
                id="code"
                inputMode="numeric"
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="123456"
              />
            </Field>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "بنتأكد…" : "أكد الرقم"}
            </Button>
            <button
              type="button"
              onClick={() => {
                setSent(null);
                setCode("");
              }}
              className="w-full text-xs text-muted hover:text-ink"
            >
              عايز تغيّر الرقم؟
            </button>
          </form>
        ) : (
          <form onSubmit={sendCode} className="mt-4 space-y-3">
            <Field label="رقم الموبايل" htmlFor="phone" hint="هنبعت كود على إيميل حسابك، لأن مفيش خدمة رسايل على الموبايل عندنا">
              <Input
                id="phone"
                inputMode="tel"
                required
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </Field>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "بنبعت…" : "ابعت الكود"}
            </Button>
            <p className="text-[11px] leading-5 text-muted">
              الكود بيروح على إيميلك لأننا لسه مش بنبعت رسايل على الموبايل. يعني بنتأكد إن الحساب بتاعك،
              ومش بنقدر نتأكد من خط الموبايل نفسه لحد ما نشغّل خدمة الرسايل القصيرة{" "}
              <span dir="ltr">SMS</span>.
            </p>
          </form>
        )}
      </Card>
    </div>
  );
}
