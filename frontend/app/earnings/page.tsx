import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGet, getCurrentUser } from "@/lib/api";
import { ButtonLink, Card, EmptyState } from "@/components/ui";
import { dateTime, money } from "@/lib/format";

export const dynamic = "force-dynamic";

type EarningRow = {
  task_id: number;
  title: string;
  amount_piasters: number;
  //: The site's cut of this trip, and what is left of it. Sent by the server
  //: so the screen shows a subtraction instead of asserting a total.
  commission_piasters?: number;
  net_piasters?: number;
  status: string;
  finished_at: string | null;
};

type Earnings = {
  completed_count: number;
  completed_piasters: number;
  commission_piasters?: number;
  net_piasters?: number;
  this_month_piasters: number;
  running_count: number;
  running_piasters: number;
  held_count: number;
  held_piasters: number;
  cancelled_count?: number;
  cancelled_piasters?: number;
  rows: EarningRow[];
};

//: What a person asks on day two: where is my money. One screen, three numbers
//: and the tasks behind them.
export default async function EarningsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "EXECUTOR") redirect("/tasks");

  const result = await apiGet<Earnings>("/api/v1/me/earnings/");
  const data = result.data;

  return (
    <div className="container-page">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">فلوسك</h1>
        <p className="mt-2 text-sm text-muted">
          كل مشوار خلّصته والسعر اللي اتفقت عليه. الأرقام دي جاية من المشاوير نفسها، مش من حساب منفصل.
        </p>
      </div>

      {!data ? (
        <EmptyState title="مقدرناش نجيب الأرقام دلوقتي" body="حدّث الصفحة وجرّب تاني." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="text-center">
              <p className="text-xs text-muted">صافي اللي وصلك</p>
              <p className="num mt-1 text-xl font-bold text-brand-700 sm:text-2xl">
                {money(data.net_piasters ?? data.completed_piasters)}
              </p>
              <p className="mt-1 text-[11px] leading-5 text-muted">
                من {data.completed_count} مشوار خلّص
                {(data.commission_piasters ?? 0) > 0
                  ? ` · ${money(data.completed_piasters)} قبل عمولة الموقع ${money(data.commission_piasters ?? 0)}`
                  : ""}
              </p>
            </Card>
            <Card className="text-center">
              <p className="text-xs text-muted">الشهر ده</p>
              <p className="num mt-1 text-2xl font-bold">{money(data.this_month_piasters)}</p>
              <p className="mt-1 text-[11px] text-muted">من أول الشهر لحد النهاردة</p>
            </Card>
            {data.held_piasters > 0 ? (
              <Card className="text-center">
                <p className="text-xs text-muted">معلّق في نزاع</p>
                <p className="num mt-1 text-2xl font-bold text-saffron-600">{money(data.held_piasters)}</p>
                <p className="mt-1 text-[11px] text-muted">{data.held_count} مشوار بيت راجعه</p>
              </Card>
            ) : null}
            <Card className="text-center">
              <p className="text-xs text-muted">شغّال عليه دلوقتي</p>
              <p className="num mt-1 text-2xl font-bold">{money(data.running_piasters)}</p>
              <p className="mt-1 text-[11px] text-muted">{data.running_count} مشوار لسه مخلصش</p>
            </Card>
            {(data.cancelled_count ?? 0) > 0 ? (
              <Card className="text-center">
                <p className="text-xs text-muted">اتلغى</p>
                <p className="num mt-1 text-2xl font-bold text-muted">{money(data.cancelled_piasters ?? 0)}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {data.cancelled_count} مشوار اتلغى قبل ما يخلص
                </p>
              </Card>
            ) : null}
          </div>

          {data.rows.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                title="لسه مفيش مشاوير خلّصتها"
                body="أول مشوار تخلّصه هيظهر هنا بسعره وتاريخه."
                action={<ButtonLink href="/available">شوف المشاوير المتاحة</ButtonLink>}
              />
            </div>
          ) : (
            <Card className="mt-5">
              <h2 className="font-display text-base font-bold">المشاوير</h2>
              <ul className="mt-3 divide-y divide-line">
                {data.rows.map((row) => (
                  <li key={row.task_id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link href={`/tasks/${row.task_id}`} className="block truncate text-sm font-semibold">
                        {row.title}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-muted">
                        #{row.task_id}
                        {row.status === "COMPLETED"
                          ? " · خلّص"
                          : row.status === "DISPUTED"
                            ? " · معلّق في نزاع"
                            : row.status === "CANCELLED"
                              ? " · اتلغى"
                              : " · لسه شغّال"}
                        {row.finished_at ? ` · ${dateTime(row.finished_at)}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p
                        className={`num text-sm font-bold ${
                          row.status === "COMPLETED"
                            ? "text-brand-700"
                            : row.status === "DISPUTED"
                              ? "text-saffron-600"
                              : "text-muted"
                        }`}
                      >
                        {money(row.net_piasters ?? row.amount_piasters)}
                      </p>
                      {(row.commission_piasters ?? 0) > 0 ? (
                        <p className="num mt-0.5 text-[11px] text-muted">
                          {money(row.amount_piasters)} − {money(row.commission_piasters ?? 0)}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
