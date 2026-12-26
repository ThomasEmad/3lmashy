import Link from "next/link";
import { getCategories, getCurrentUser } from "@/lib/api";
import { ButtonLink, Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const [categories, user] = await Promise.all([getCategories(), getCurrentUser()]);
  //: The executor takes a مشوار and the customer publishes a طلب, so the same
  //: taxonomy carries the word for the side that is reading it.
  const executor = user?.role === "EXECUTOR";
  const kind = executor ? "المشاوير" : "الطلبات";

  return (
    <div className="container-page">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">أنواع {kind}</h1>
          <p className="mt-2 text-sm text-muted">
            اختار النوع، وهنعرض عليك الحقول اللي محتاجينها بالظبط.
          </p>
        </div>
        {executor ? null : <ButtonLink href="/tasks/new">اطلب حاجة</ButtonLink>}
      </div>

      {categories.length === 0 ? (
        <EmptyState
          title={`لسه مفيش أنواع ${kind}`}
          body={`أنواع ${kind} بتظهر هنا لما فريق عالماشي يفعّلها. جرّب تحديث الصفحة بعد شوية.`}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => (
            <Card key={category.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-lg font-bold">{category.name_ar}</h2>
                {category.requires_evidence ? (
                  <span className="rounded-full bg-saffron-100 px-2 py-1 text-[11px] font-semibold text-saffron-600">
                    إثبات مطلوب
                  </span>
                ) : null}
              </div>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{category.description_ar}</p>
              <ul className="mt-4 space-y-1.5 text-xs text-ink-soft">
                {category.required_fields.map((field) => (
                  <li key={field.key} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                    {field.label_ar}
                    {field.required ? <span className="text-red-600">*</span> : null}
                  </li>
                ))}
              </ul>
              <Link
                href={`/tasks/new?category=${category.slug}`}
                className="mt-5 rounded-xl border border-brand-300 px-4 py-2.5 text-center text-sm font-semibold text-brand-700 hover:bg-brand-50"
              >
                اطلب {category.name_ar}
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
