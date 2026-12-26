import Link from "next/link";

export const metadata = {
  title: "الخصوصية — عالماشي",
};

const UPDATED = "26 ديسمبر 2026";

export default function PrivacyPage() {
  return (
    <div className="container-page max-w-2xl py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">الخصوصية في عالماشي</h1>
        <Link href="/" className="text-xs text-muted underline">
          رجوع
        </Link>
      </div>
      <p className="mt-2 text-xs text-muted">آخر تحديث: {UPDATED}</p>

      <div className="mt-6 space-y-6 text-sm leading-7 text-ink-soft">
        <section>
          <h2 className="font-display text-base font-bold text-ink">إحنا بنجمع إيه</h2>
          <ul className="mt-2 list-disc space-y-1 pe-5">
            <li>رقم الموبايل: هو اللي بتدخل بيه، وهو اللي الطرف التاني بيوصلك عليه بعد ما ياخد المشوار.</li>
            <li>الاسم: يظهر للطرف التاني بس بعد ما المشوار يتقبل، ومش بيظهر لحد قبل كده.</li>
            <li>الإيميل لو كتبته: بنبعت عليه كود التأكيد، وبنستخدمه لو حبيت نرجعلك حسابك.</li>
            <li>كلمة السر: بتتخزن مشفّرة، ومحدش يقدر يقراها، ولا إحنا كمان.</li>
            <li>بيانات المشوار: عنوانه، والكلام اللي كتبته، والمكان اللي حددته على الخريطة بإحداثياته، والفلوس اللي هتدفعها.</li>
            <li>سجل الاستخدام: وقت الدخول، وعنوان الإنترنت (IP)، ونوع الجهاز — عشان نحمي الحساب ونمنع المحاولات المتكررة.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-base font-bold text-ink">بنجمعها ليه</h2>
          <p className="mt-2">
            كل حاجة ليها سبب: الموبايل عشان الطرفين يوصلوا لبعض، والمكان عشان المشوار يظهر على الخريطة
            لحد قريب منه، والفلوس عشان نضمن إن المشوار في حدود ألف جنيه، والـ IP عشان نمنع التخمين
            المتكرر على الأكواد وكلمات السر.
          </p>
        </section>

        <section>
          <h2 className="font-display text-base font-bold text-ink">اللي مش بنعمله</h2>
          <ul className="mt-2 list-disc space-y-1 pe-5">
            <li>مفيش بيع لبياناتك لأي حد، ولا إعلانات، ولا تتبّع لدخل من وراك.</li>
            <li>مفيش قراءة لرسايلك أو صورك أو ملفاتك على تليفونك.</li>
            <li>مفيش بيانات كروت بنك دلوقتي: الدفع بالكاش بين الطرفين، ومفيش بوابة دفع متوصلة بالموقع.</li>
            <li>مفيش تتبّع لمكانك في الخلفية. المكان بيتحدد لما إنت تفتح الخريطة وتختار نقطة بنفسك.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-base font-bold text-ink">مين بيشوف إيه</h2>
          <p className="mt-2">
            اللي منشور على الخريطة لأي حد: نوع المشوار، وقيمته، وحالته، ومكانه. اسمك مش ظاهر لحد قبل ما
            حد يقبل المشوار. فريق عالماشي بيشوف تفاصيل أكتر عشان يشغّل المنصة، وكل تصرّف من الفريق
            بيتسجل في سجل تدقيق مقفول، مش بيتعدّل ولا بيتشال.
          </p>
        </section>

        <section>
          <h2 className="font-display text-base font-bold text-ink">بنحتفظ بيها قد إيه</h2>
          <ul className="mt-2 list-disc space-y-1 pe-5">
            <li>أكواد التأكيد: بتنتهي بعد دقايق، وبتتشال بعد الاستخدام.</li>
            <li>بيانات الحساب والمشاوير: طول ما الحساب شغّال، وبعدها المدة اللي القانون يطلبها.</li>
            <li>سجل التدقيق: بيفضل، عشان أي قرار إداري يبقى له أثر يمكن مراجعته.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-base font-bold text-ink">حقوقك</h2>
          <p className="mt-2">
            تقدر تطلب نسخة من بياناتك، أو تصحيحها، أو مسح حسابك وبياناتك، أو تعرف مين اطّلع عليها.
            ابعت طلبك من الإيميل المسجّل عندنا على{" "}
            <a href="mailto:tomasemad286@gmail.com" className="text-brand-700 underline">
              tomasemad286@gmail.com
            </a>{" "}
            وهنرد عليك في مدة أقصاها ثلاثين يوم. لو حابب تقدّم شكوى، اكتب لنا الأول وهنراجعها، وإنت
            محقّ في التوجّه لجهاز حماية البيانات الشخصية في مصر.
          </p>
        </section>

        <section>
          <h2 className="font-display text-base font-bold text-ink">الإطار القانوني</h2>
          <p className="mt-2">
            بنتعامل مع بياناتك على أساس قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020: نجمع
            أقل قدر لازم لخدمة واضحة، ونستخدمه في الغرض اللي اتجمع عشانه، ونحافظ عليه، ونديك حقّك في
            الوصول والمسح والاعتراض.
          </p>
        </section>

        <section>
          <h2 className="font-display text-base font-bold text-ink">تغييرات على الصفحة دي</h2>
          <p className="mt-2">
            لو غيّرنا حاجة جوهرية، هنكتب التاريخ الجديد فوق، وهنبلّغك داخل التطبيق قبل ما التغيير
            يشتغل.
          </p>
        </section>
      </div>
    </div>
  );
}
