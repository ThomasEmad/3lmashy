"use client";

//: The same rule as the 404: when something breaks, the screen that appears is
//: still ours, in Arabic, and offers one thing to do.
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="container-page max-w-xl py-16 text-center">
      <h1 className="font-display text-2xl font-bold">حصلت مشكلة عندنا</h1>
      <p className="mt-2 text-sm leading-6 text-ink-soft">
        محاولتك ما وصلتش. جرّب تاني، ولو المشكلة فضلت ارجع للصفحة اللي قبلها.
      </p>
      <button
        onClick={reset}
        className="mt-6 inline-flex items-center justify-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
      >
        جرّب تاني
      </button>
    </div>
  );
}
