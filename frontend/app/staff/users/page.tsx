import { redirect } from "next/navigation";
import { apiGet, getCurrentUser } from "@/lib/api";
import { StaffGate } from "@/components/StaffGate";
import { StaffShell, AuditNotice } from "@/components/StaffShell";
import { StaffUnlockForm } from "@/components/StaffUnlockForm";
import { Chip } from "@/components/ui";
import { ROLE_LABELS, VERIFICATION_LABELS, shortDate } from "@/lib/format";
import type { Paginated, User } from "@/lib/types";

export const dynamic = "force-dynamic";

const VERIFICATION_TONE: Record<string, string> = {
  VERIFIED: "bg-brand-50 text-brand-700",
  UNVERIFIED: "bg-line/70 text-ink-soft",
  PENDING: "bg-saffron-100 text-saffron-600",
  UNDER_REVIEW: "bg-saffron-100 text-saffron-600",
  RESTRICTED: "bg-red-50 text-red-700",
  SUSPENDED: "bg-red-50 text-red-700",
};

export default async function StaffUsersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "STAFF") redirect("/tasks");

  const result = await apiGet<Paginated<User>>("/api/v1/admin/users/?page_size=50");
  const users = result.data?.results ?? [];

  return (
    <StaffShell
      title="الناس"
      subtitle="مين أكّد حسابه، ومين رقمه لسه مش متأكد، ونوع الحساب ودرجة الخطورة."
      active="/staff/users"
    >
      <div className="mb-4">
        <AuditNotice>فتح قائمة الناس بيتسجل في سجل التدقيق باسمك ووقت الفتح.</AuditNotice>
      </div>

      <div className="mb-4">
        <StaffUnlockForm />
      </div>

      <div className="card overflow-hidden">
        <table className="hidden w-full text-sm sm:table">
          <thead className="bg-sand text-xs text-muted">
            <tr>
              <th className="px-4 py-3 text-start font-semibold">الاسم</th>
              <th className="px-4 py-3 text-start font-semibold">الموبايل</th>
              <th className="px-4 py-3 text-start font-semibold">النوع</th>
              <th className="px-4 py-3 text-start font-semibold">الحساب</th>
              <th className="px-4 py-3 text-start font-semibold">الرقم</th>
              <th className="px-4 py-3 text-start font-semibold">الخطورة</th>
              <th className="px-4 py-3 text-start font-semibold">تاريخ الانضمام</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {users.map((row) => (
              <tr key={row.id} className="hover:bg-sand/60">
                <td className="px-4 py-3 font-semibold">{row.name}</td>
                <td className="num px-4 py-3 text-ink-soft">{row.phone}</td>
                <td className="px-4 py-3">{ROLE_LABELS[row.role] ?? row.role}</td>
                <td className="px-4 py-3">
                  <Chip className={VERIFICATION_TONE[row.verification_status] ?? "bg-line/70"}>
                    {VERIFICATION_LABELS[row.verification_status] ?? row.verification_status}
                  </Chip>
                </td>
                <td className="px-4 py-3">
                  {row.is_phone_verified ? (
                    <Chip className="bg-brand-50 text-brand-700">متأكد</Chip>
                  ) : (
                    <Chip className="bg-saffron-100 text-saffron-600">مش متأكد</Chip>
                  )}
                </td>
                <td className="num px-4 py-3">{row.risk_score}</td>
                <td className="px-4 py-3 text-muted">{shortDate(row.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <ul className="divide-y divide-line/70 sm:hidden">
          {users.map((row) => (
            <li key={row.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{row.name}</p>
                  <p className="num mt-0.5 text-xs text-muted">{row.phone}</p>
                </div>
                <Chip className={VERIFICATION_TONE[row.verification_status] ?? "bg-line/70"}>
                  {VERIFICATION_LABELS[row.verification_status] ?? row.verification_status}
                </Chip>
              </div>
              <p className="mt-2 text-xs text-muted">
                {ROLE_LABELS[row.role] ?? row.role} · خطورة {row.risk_score} · {shortDate(row.created_at)}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </StaffShell>
  );
}
