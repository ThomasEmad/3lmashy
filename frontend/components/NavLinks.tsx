"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/types";

export type NavItem = { href: string; label: string };

export function navItems(role: Role | null): NavItem[] {
  if (!role) return [{ href: "/categories", label: "التصنيفات" }];
  if (role === "STAFF")
    return [
      { href: "/staff", label: "لوحة الفريق" },
      { href: "/staff/tasks", label: "الطلبات" },
      { href: "/staff/users", label: "المستخدمين" },
    ];
  if (role === "EXECUTOR")
    return [
      { href: "/available", label: "طلبات متاحة" },
      { href: "/tasks", label: "طلباتي" },
      { href: "/categories", label: "التصنيفات" },
    ];
  return [
    { href: "/tasks", label: "طلباتي" },
    { href: "/tasks/new", label: "طلب جديد" },
    { href: "/categories", label: "التصنيفات" },
  ];
}

export function NavLinks({ role }: { role: Role | null }) {
  const pathname = usePathname();
  return (
    <nav className="hidden items-center gap-1 sm:flex">
      {navItems(role).map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
              active ? "bg-brand-50 text-brand-700" : "text-ink-soft hover:bg-line/40"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
