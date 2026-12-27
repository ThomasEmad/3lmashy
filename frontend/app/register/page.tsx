"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Alert, Button, Card, Field, Input, Select } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { normalizeEgyptPhone } from "@/lib/phone";

function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(params.get("role") === "EXECUTOR" ? "EXECUTOR" : "CUSTOMER");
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
    setPhone(checked.local);
    setBusy(true);
    try {
      await api.post("/api/v1/auth/register/", {
        phone: checked.local,
        email: email.trim(),
        password,
        name,
        role,
      });
      const target = email.trim()
        ? `/verify?email=${encodeURIComponent(email.trim())}&phone=${encodeURIComponent(checked.local)}&role=${role}`
        : `/verify?phone=${encodeURIComponent(checked.local)}&role=${role}`;
      router.push(target);
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر افتح حساب. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        {error ? <Alert>{error}</Alert> : null}
        <Field label="الاسم" htmlFor="name">
          <Input id="name" required value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field
          label="رقم الموبايل"
          htmlFor="phone"
          hint="رقمك بيتحفظ كبيانات حسابك. تأكيده بالرسايل لسه مش متاح، ولو عندك إيميل الكود يوصلك عليه."
        >
          <Input
            id="phone"
            inputMode="tel"
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="01xxxxxxxxx"
          />
        </Field>
        <Field
          label="الإيميل (اختياري)"
          htmlFor="email"
          hint="لو كتبته، كود التأكيد يوصلك على الإيميل بدل الموبايل"
        >
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
          />
        </Field>
        <Field label="كلمة السر" htmlFor="password" hint="8 حروف على الأقل، مش أرقام بس">
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label="نوع الحساب" htmlFor="role">
          <Select id="role" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="CUSTOMER">محتاج حاجة — بطلب</option>
            <option value="EXECUTOR">منفّذ — بدوّر على مشوار عالماشي</option>
          </Select>
        </Field>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "بنجهّز حسابك…" : "افتح حساب"}
        </Button>
      </form>
    </Card>
  );
}

export default function RegisterPage() {
  return (
    <div className="container-page max-w-md">
      <div className="mb-6 mt-4 text-center">
        <h1 className="text-2xl font-bold">إنشاء حساب</h1>
        <p className="mt-2 text-sm text-muted">دقيقة واحدة، وبعدها تقدر تنشر أول طلب.</p>
      </div>
      <Suspense fallback={<Card>…</Card>}>
        <RegisterForm />
      </Suspense>
      <p className="mt-5 text-center text-sm text-muted">
        عندك حساب؟{" "}
        <Link href="/login" className="font-semibold text-brand-600 hover:underline">
          سجّل يلا ندخل
        </Link>
      </p>
    </div>
  );
}
