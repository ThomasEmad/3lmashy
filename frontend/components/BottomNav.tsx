"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/types";
import { navItems } from "./NavLinks";

//: One glyph per destination. Every href navItems() can return needs an entry:
//: the fallback used to be the list icon, which made three tabs on the executor's
//: bar look identical.
const icons: Record<string, string> = {
  "/tasks": "M4 6h16M4 12h16M4 18h10",
  "/tasks/new": "M12 5v14M5 12h14",
  "/categories": "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z",
  "/available": "M12 21c4-4.4 6-7.6 6-10a6 6 0 10-12 0c0 2.4 2 5.6 6 10zM12 11a2 2 0 100-4 2 2 0 000 4z",
  "/trips": "M7 17a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM17 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM9 14.5h4a2.5 2.5 0 000-5H9",
  "/earnings": "M4 8h16v10H4zM4 8l3-3h9l3 3M15 13h2",
  "/staff": "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z",
  "/staff/tasks": "M4 6h16M4 12h16M4 18h10",
  "/staff/users": "M12 12a4 4 0 100-8 4 4 0 000 8zM5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5",
};

const FALLBACK_ICON = "M12 9a3 3 0 100 6 3 3 0 000-6z";

export function BottomNav({ role }: { role: Role | null }) {
  const pathname = usePathname();
  if (!role) return null;
  const items = navItems(role).slice(0, 3);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden">
      <ul className="flex items-stretch justify-around">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={`flex flex-col items-center gap-1 py-2 text-2xs font-bold transition-colors ${
                  active ? "text-brand-700" : "text-muted"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className={`h-[22px] w-[22px] ${active ? "stroke-[2.1]" : "stroke-[1.7]"}`}
                  fill="none"
                  stroke="currentColor"
                >
                  <path d={icons[item.href] ?? FALLBACK_ICON} strokeLinecap="round" strokeLinejoin="round" />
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
