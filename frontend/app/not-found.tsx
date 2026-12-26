import Link from "next/link";

//: Next ships an English "404: This page could not be found" by default. On a
//: product that is entirely Arabic, a wrong link should not be the one screen
//: that answers in another language.
export default function NotFound() {
  return (
    <div className="container-page max-w-xl py-16 text-center">
      <p className="num text-5xl font-bold text-brand-700">404</p>
      <h1 className="mt-4 font-display text-2xl font-bold">الصفحة دي مش موجودة</h1>
      <p className="mt-2 text-sm leading-6 text-ink-soft">
        يمكن اللينك قديم، أو اتكتب غلط. مش مشكلة، ارجع من هنا.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link
          href="/tasks"
          className="inline-flex items-center justify-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          مشاويري
        </Link>
        <Link
          href="/available"
          className="inline-flex items-center justify-center rounded-xl border border-brand-300 bg-surface px-4 py-2.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
        >
          المشاوير المتاحة
        </Link>
        <Link
          href="/categories"
          className="inline-flex items-center justify-center rounded-xl border border-brand-300 bg-surface px-4 py-2.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
        >
          أنواع المشاوير
        </Link>
      </div>
    </div>
  );
}
