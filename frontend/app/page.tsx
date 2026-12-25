import Link from "next/link";
import { getCategories, getCurrentUser } from "@/lib/api";
import { ButtonLink, Card } from "@/components/ui";

const steps = [
  { title: "اكتب طلبك", body: "اختار التصنيف، حدّد مكان الاستلام والوصول، واكتب ميزانيتك بالجنيه." },
  { title: "حد يستلم المشوار", body: "منفّذ موثّق بيستلم الطلب، وكل خطوة بتتسجل في مسار الطلب." },
  { title: "تابع لحد التسليم", body: "تشوف كل تغيير في الحالة بوقته وصاحبه، وتأكد الاستلام في الآخر." },
];

export default async function HomePage() {
  const [categories, user] = await Promise.all([getCategories(), getCurrentUser()]);

  return (
    <div className="container-page space-y-14">
      <section className="overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
        <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
              منصة مصرية للمهام والمشاوير
            </span>
            <h1 className="mt-5 text-3xl font-bold leading-[1.35] sm:text-4xl lg:text-[2.6rem]">
              أي حاجة محتاجها…
              <br />
              في طريق حد رايحها
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-ink-soft sm:text-base">
              اطلب توصيل طلب، شراء من محل، أو مشوار بسيط. حد من الناس اللي في نفس الطريق بيستلمه،
              وإنت بتتابع كل خطوة من أول ما تنشر لحد ما تستلم.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <ButtonLink href={user ? "/tasks/new" : "/register"}>اطلب مشوار</ButtonLink>
              <ButtonLink href={user ? "/available" : "/register?role=EXECUTOR"} variant="secondary">
                اشتغل معانا
              </ButtonLink>
            </div>
            <dl className="mt-8 grid grid-cols-3 gap-3 border-t border-line pt-5 text-center">
              <div>
                <dt className="text-[11px] text-muted">أقصى قيمة للطلب</dt>
                <dd className="num mt-1 text-base font-bold">1,000 ج.م</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">تصنيفات جاهزة</dt>
                <dd className="num mt-1 text-base font-bold">{categories.length}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">توثيق بالموبايل</dt>
                <dd className="mt-1 text-base font-bold">مطلوب</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl bg-sand p-5">
            <div className="rounded-xl bg-surface p-4 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-muted">طلب توصيل</p>
                <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700">
                  منشور
                </span>
              </div>
              <p className="mt-3 font-display text-sm font-bold">شنطة سفر من وسط البلد</p>
              <div className="mt-3 space-y-2 text-[11px] text-ink-soft">
                <p className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-brand-600" />
                  الاستلام: شارع الجيش، القاهرة
                </p>
                <p className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-saffron-400" />
                  الوصول: شارع الهرم، الجيزة
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                <span className="text-[11px] text-muted">الميزانية</span>
                <span className="num text-sm font-bold">80.00 ج.م</span>
              </div>
            </div>
            <p className="mt-3 text-center text-[11px] text-muted">
              كل تغيير في الحالة بيتسجل باسم صاحبه ووقته
            </p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-xl font-bold">إزاي عالماشي بيشتغل؟</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          {steps.map((step, index) => (
            <Card key={step.title}>
              <span className="num flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-sm font-bold text-brand-700">
                {index + 1}
              </span>
              <h3 className="mt-4 text-base font-bold">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.body}</p>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <div className="flex items-end justify-between">
          <h2 className="text-xl font-bold">التصنيفات</h2>
          <Link href="/categories" className="text-sm font-semibold text-brand-600 hover:underline">
            كل التصنيفات
          </Link>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/tasks/new?category=${category.slug}`}
              className="card flex h-full flex-col p-5 transition hover:border-brand-300 hover:shadow-lift"
            >
              <p className="font-display text-base font-bold">{category.name_ar}</p>
              <p className="mt-2 flex-1 text-xs leading-relaxed text-muted">{category.description_ar}</p>
              <p className="mt-4 text-[11px] font-semibold text-brand-600">
                {category.required_fields.length} حقول مطلوبة
              </p>
            </Link>
          ))}
        </div>
      </section>

      <section className="rounded-3xl bg-ink px-6 py-10 text-center text-white sm:px-10">
        <h2 className="text-2xl font-bold text-white">ابدأ بطلب واحد</h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-white/70">
          التسجيل مجاني، وتوثيق الموبايل بيتم بكود بيتبعتلك. بعدها تقدر تنشر طلبك في أقل من دقيقة.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <ButtonLink href={user ? "/tasks/new" : "/register"}>أنشئ حساب</ButtonLink>
          <Link
            href="/login"
            className="rounded-xl border border-white/25 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
          >
            عندي حساب
          </Link>
        </div>
      </section>
    </div>
  );
}
