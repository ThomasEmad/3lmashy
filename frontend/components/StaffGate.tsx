import Link from "next/link";

/**
 * What a staff member sees when the server refuses a staff endpoint.
 *
 * A 403 here is almost always the two-factor gate: staff tools are closed until
 * an authenticator app is confirmed on the account. Saying that, with the way to
 * fix it, beats "تعذّر تحميل البيانات".
 */
export function StaffGate({ status }: { status: number }) {
  if (status !== 403) {
    return <p className="card p-6 text-sm text-muted">تعذّر تحميل البيانات. حدّث الصفحة.</p>;
  }
  return (
    <div className="card p-6">
      <p className="font-display text-base font-bold">أدوات الفريق مقفولة لحد ما تفعّل التحقق بخطوتين</p>
      <p className="mt-2 text-sm leading-6 text-ink-soft">
        حساب الموظف لازم يكون مربوط بتطبيق مصادقة (Google Authenticator أو ما شابه) قبل ما يفتح أي شاشة
        من شاشات الإدارة.
      </p>
      <Link
        href="/settings/security"
        className="mt-4 inline-block rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white"
      >
        افتح صفحة الأمان وفعّله
      </Link>
    </div>
  );
}
