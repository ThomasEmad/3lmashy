import Link from "next/link";

export const metadata = { title: "مفيش نت — عالماشي" };

/** What a phone shows when the connection is gone. */
export default function OfflinePage() {
  return (
    <main className="container-page flex min-h-[70vh] max-w-md flex-col items-center justify-center text-center">
      <h1 className="text-2xl font-bold">مفيش نت دلوقتي</h1>
      <p className="mt-3 text-sm leading-6 text-ink-soft">
        الصفحة دي محفوظة على تليفونك، لكن أي حاجة محتاجة السيرفر — طلبك، فلوسك، رسايلك —
        محتاجة الاتصال يرجع.
      </p>
      <Link href="/" className="btn btn-primary mt-6">
        جرّب تاني
      </Link>
    </main>
  );
}
