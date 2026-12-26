import Link from "next/link";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * كلّمنا.
 *
 * The address is not written here and not invented: it comes from the
 * environment, and until the owner gives one the page says so plainly instead
 * of offering a mailbox nobody reads.
 */
const SUPPORT_CONTACT = (process.env.NEXT_PUBLIC_SUPPORT_CONTACT ?? "").trim();

export default function ContactPage() {
  return (
    <div className="container-page max-w-xl space-y-5 py-6">
      <div>
        <h1 className="text-2xl font-bold">كلّمنا</h1>
        <p className="mt-1 text-sm text-muted">
          لو حصلت مشكلة في طلب، أو عندك سؤال قبل ما تطلب، أو عايز ترجع في حاجة — ابدأ من هنا.
        </p>
      </div>

      <Card>
        <h2 className="font-display text-base font-bold">مشكلة في طلب شغّال</h2>
        <p className="mt-1 text-xs leading-6 text-ink-soft">
          أسرع طريق إنك تفتح نزاع من صفحة الطلب نفسها: بتختار نوع المشكلة وبتكتب اللي حصل، والكلام
          والخطوات محفوظين عندنا وبنراجعهم. النزاع بيوقف الفلوس لحد ما يتحل.
        </p>
        <Link href="/tasks" className="mt-2 inline-block text-sm font-semibold text-brand-700 underline">
          روح لطلباتي
        </Link>
      </Card>

      <Card>
        <h2 className="font-display text-base font-bold">حاجة تانية</h2>
        {SUPPORT_CONTACT ? (
          <p className="mt-2 text-sm leading-6">
            اكتب لنا على{" "}
            <a href={`mailto:${SUPPORT_CONTACT}`} className="font-semibold text-brand-700 underline" dir="ltr">
              {SUPPORT_CONTACT}
            </a>
            ، وبنرد في يوم عمل.
          </p>
        ) : (
          <p className="mt-2 rounded-xl bg-sand px-3 py-2 text-xs leading-6 text-ink-soft">
            قناة التواصل لسه مش متظبطة عندنا. لو عندك مشكلة في طلب، افتح نزاع من صفحة الطلب — ده
            الطريق اللي بنتابعه فعليًا دلوقتي.
          </p>
        )}
      </Card>

    </div>
  );
}
