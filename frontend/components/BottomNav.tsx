"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/types";
import { navItems } from "./NavLinks";

const icons: Record<string, string> = {
  "/tasks": "M4 6h16M4 12h16M4 18h10",
  "/tasks/new": "M12 5v14M5 12h14",
  "/categories": "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z",
  "/available": "M4 7h16M4 12h10M4 17h7",
  "/staff": "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z",
  "/staff/tasks": "M4 6h16M4 12h16M4 18h10",
  "/staff/users": "M12 12a4 4 0 100-8 4 4 0 000 8zM5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5",
};

export function BottomNav({ role }: { role: Role | null }) {
  const pathname = usePathname();
  if (!role) return null;
  const items = navItems(role).slice(0, 3);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
      <ul className="flex items-stretch justify-around">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${
                  active ? "text-brand-600" : "text-muted"
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7">
                  <path d={icons[item.href] ?? icons["/tasks"]} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
