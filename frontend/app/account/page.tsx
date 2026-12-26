import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGet, getCurrentUser } from "@/lib/api";
import { ButtonLink, Card, EmptyState } from "@/components/ui";
import { WithdrawalsPanel } from "@/components/WithdrawalsPanel";
import { dateTime, money } from "@/lib/format";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

type WalletRow = {
  id: number;
  kind: "EARNING" | "COMMISSION" | "WITHDRAWAL_HOLD" | "WITHDRAWAL_PAID" | "REFUND";
  amount_piasters: number;
  task_id: number | null;
  task_title: string;
  note: string;
  created_at: string;
};

type Wallet = {
  balance_piasters: number;
  currency: string;
  rows: WalletRow[];
};

type SavedPlace = { id: number; label: string; address: string; lat: string; lng: string };

//: What each kind of movement is, in the words a person uses for it. The sign
//: comes from the amount itself, never from the label.
const KIND_LABELS: Record<WalletRow["kind"], string> = {
  EARNING: "أجر مشوار",
  COMMISSION: "عمولة الموقع",
  WITHDRAWAL_HOLD: "طلب سحب",
  WITHDRAWAL_PAID: "سحب اتحوّل",
  REFUND: "مبلغ رجع",
};

const ROLE_LABELS: Record<User["role"], string> = {
  CUSTOMER: "صاحب طلبات",
  EXECUTOR: "منفّذ مشاوير",
  STAFF: "فريق عالماشي",
};

/**
 * حسابي: who you are here, what your wallet says, and the places you saved.
 *
 * The wallet block is the ledger itself rather than a total with no past: the
 * balance is the sum of the rows under it, so the number at the top can always
 * be pointed at the work that made it.
 */
export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [walletResult, placesResult] = await Promise.all([
    apiGet<Wallet>("/api/v1/me/wallet/"),
    apiGet<SavedPlace[]>("/api/v1/auth/me/addresses/"),
  ]);
  const wallet = walletResult.data;
  const places = placesResult.data ?? [];

  return (
    <div className="container-page max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">حسابي</h1>
        <p className="mt-1 text-sm text-muted">اسمك، ومحفظتك، والأماكن اللي بترجع لها.</p>
      </div>

      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-lg font-bold">{user.name}</p>
            <p className="num mt-0.5 text-sm text-muted" dir="ltr">
              {user.phone}
            </p>
          </div>
          <span className="chip shrink-0 bg-sand-deep text-ink-soft">{ROLE_LABELS[user.role] ?? user.role}</span>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted">معانا من</dt>
            <dd className="num mt-0.5">{dateTime(user.created_at)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">رقمك</dt>
            <dd className="mt-0.5">
              {user.is_phone_verified ? "متأكد" : <span className="text-saffron-600">محتاج تأكيد</span>}
            </dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <ButtonLink href="/settings/phone" variant="secondary">
            غيّر رقمي
          </ButtonLink>
          <ButtonLink href="/settings/security" variant="secondary">
            الأمان
          </ButtonLink>
          {user.role === "EXECUTOR" ? (
            <ButtonLink href="/earnings" variant="secondary">
              فلوسك
            </ButtonLink>
          ) : null}
        </div>
      </Card>

      <Card>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">المحفظة</h2>
            <p className="mt-1 text-[11px] text-muted">
              الرصيد ده مجموع الحركات اللي تحتيه — مفيش رقم محفوظ لوحده.
            </p>
          </div>
          <p className="num shrink-0 text-2xl font-bold text-brand-700">
            {wallet ? money(wallet.balance_piasters) : "—"}
          </p>
        </div>

        {!wallet ? (
          <p className="mt-3 text-xs text-muted">مقدرناش نجيب المحفظة دلوقتي. حدّث الصفحة وجرّب تاني.</p>
        ) : wallet.rows.length === 0 ? (
          <p className="mt-3 text-xs text-muted">
            لسه مفيش حركة. أول مشوار يخلص، أجره وعمولة الموقع هيظهروا هنا.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {wallet.rows.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {KIND_LABELS[row.kind] ?? row.note}
                    {row.task_id ? (
                      <Link href={`/tasks/${row.task_id}`} className="ms-1 text-xs font-normal text-muted underline">
                        #{row.task_id}
                      </Link>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">{dateTime(row.created_at)}</p>
                </div>
                {/* Left-to-right on purpose: in an Arabic line the sign of a
                    negative amount would otherwise jump to the wrong end. */}
                <p
                  dir="ltr"
                  className={`num shrink-0 text-sm font-bold ${
                    row.amount_piasters < 0 ? "text-ink-soft" : "text-brand-700"
                  }`}
                >
                  {row.amount_piasters < 0 ? "−" : "+"}
                  {money(Math.abs(row.amount_piasters))}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {user.role === "EXECUTOR" ? <WithdrawalsPanel /> : null}

      <Card>
        <h2 className="font-display text-base font-bold">أماكنك</h2>
        <p className="mt-1 text-[11px] text-muted">الأماكن اللي حفظتها، بتظهر كأزرار وقت ما تحدد مكان الطلب.</p>
        {places.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              title="مفيش أماكن محفوظة"
              body="وانت بتحدد مكان الطلب على الخريطة، اضغط «احفظ المكان ده للمرة الجاية»."
            />
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {places.map((place) => (
              <li key={place.id} className="rounded-xl border border-line p-3">
                <p className="text-sm font-semibold">{place.label}</p>
                <p className="mt-0.5 text-[11px] text-muted">{place.address}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
