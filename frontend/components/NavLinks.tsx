"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/types";

export type NavItem = { href: string; label: string };

export function navItems(role: Role | null): NavItem[] {
  if (!role) return [{ href: "/categories", label: "أنواع الطلبات" }];
  if (role === "STAFF")
    return [
      { href: "/staff", label: "لوحة فريق عالماشي" },
      { href: "/staff/tasks", label: "المشاوير" },
      { href: "/staff/users", label: "الناس" },
    ];
  if (role === "EXECUTOR")
    return [
      { href: "/available", label: "مشوار عالماشي" },
      { href: "/offers", label: "عروضي" },
      { href: "/tasks", label: "مشاويري" },
      { href: "/trips", label: "رحلاتي" },
      { href: "/earnings", label: "فلوسك" },
      { href: "/categories", label: "أنواع المشاوير" },
    ];
  return [
    { href: "/tasks", label: "طلباتي" },
    { href: "/tasks/new", label: "اطلب" },
    { href: "/categories", label: "أنواع الطلبات" },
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
