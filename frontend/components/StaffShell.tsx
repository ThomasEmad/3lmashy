import Link from "next/link";
import type { ReactNode } from "react";

export function StaffShell({
  title,
  subtitle,
  active,
  children,
}: {
  title: string;
  subtitle?: string;
  active: string;
  children: ReactNode;
}) {
  const tabs = [
    { href: "/staff", label: "نظرة عامة" },
    { href: "/staff/tasks", label: "المشاوير" },
    { href: "/staff/users", label: "الناس" },
    { href: "/staff/disputes", label: "النزاعات" },
  ];
  return (
    <div className="container-page">
      <div className="mb-5">
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle ? <p className="mt-2 text-sm text-muted">{subtitle}</p> : null}
      </div>
      <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold ${
              active === tab.href ? "bg-brand-600 text-white" : "text-ink-soft hover:bg-line/40"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>
      {children}
    </div>
  );
}

export function AuditNotice({ children }: { children?: ReactNode }) {
  return (
    <p className="rounded-xl border border-saffron-400/40 bg-saffron-100/70 px-3.5 py-2.5 text-xs font-medium text-saffron-600">
      {children ??
        "أي إجراء هنا بيتكتب في سجل التدقيق: مين عمله، والحالة قبل وبعد، والسبب."}
    </p>
  );
}
