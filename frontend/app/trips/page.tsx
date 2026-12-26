import { redirect } from "next/navigation";
import { apiGet, getCurrentUser } from "@/lib/api";
import { TripPlanner } from "@/components/TripPlanner";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";

export type TripRow = {
  id: number;
  origin_address: string;
  destination_address: string;
  departure_at: string;
  capacity_kg: string | null;
  transport_mode: string;
  status: string;
  status_label: string;
};

export default async function TripsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "EXECUTOR") redirect("/tasks");

  const result = await apiGet<TripRow[]>("/api/v1/trips/");
  const trips = result.data ?? [];

  return (
    <div className="container-page max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">رحلاتي</h1>
        <p className="mt-2 text-sm text-muted">
          لو رايح مكان أصلاً، قولنا وانت رايح امتى — وبنوريك المشاوير اللي على طريقك، من غير ما حد يعرف مكانك.
        </p>
      </div>

      <TripPlanner trips={trips} />

      <Card>
        <h2 className="font-display text-base font-bold">إزاي بنحسب «على طريقك»؟</h2>
        <p className="mt-2 text-xs leading-6 text-muted">
          بنبص على مشوارين بس: المشوار اللي بيبدأ قريب من نقطة انطلاقك (3 كيلو)، واللي بيخلص قريب من
          وصولك (5 كيلو). لو الاتنين مظبوطين، المشوار على سكتك فعلاً ومش هتلف كتير عشانه. مكانك مش
          بيتنشر ولا بيتشارك مع حد.
        </p>
      </Card>
    </div>
  );
}
