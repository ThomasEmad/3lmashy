"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Category, Task } from "@/lib/types";
import { TaskMap } from "./TaskMap";
import { TaskCard } from "./TaskCard";
import { categoryLabel, statusLabel } from "@/lib/labels";

type MapTask = Task;

const STATUS_FILTERS = [
  { value: "", label: "كل المشاوير" },
  { value: "PUBLISHED", label: "مستنية حد ياخدها" },
  { value: "OFFER_SELECTED", label: "متفق عليها" },
  { value: "IN_TRANSIT", label: "في الطريق" },
];

export function MapHome({
  tasks,
  categories,
  signedIn = false,
}: {
  tasks: MapTask[];
  categories: Category[];
  signedIn?: boolean;
}) {
  const [live, setLive] = useState<MapTask[]>(tasks);
  const [view, setView] = useState<"map" | "list">("map");
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);

  // The map is a surface people keep open, so the tasks on it refresh themselves
  // instead of freezing at whatever the page loaded with.
  useEffect(() => {
    setLive(tasks);
  }, [tasks]);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const response = await fetch("/api/v1/tasks/?page_size=60", {
          headers: { accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) return;
        const data = (await response.json()) as { results?: MapTask[] };
        if (!cancelled && Array.isArray(data.results)) {
          setLive(data.results);
          setRefreshedAt(new Date());
        }
      } catch {
        /* a failed refresh leaves the last good list on screen */
      }
    };
    const id = window.setInterval(tick, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);
  const tasksLive = live;
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");

  const visible = useMemo(
    () =>
      tasksLive.filter((task) => {
        if (category && task.category_slug !== category) return false;
        if (status === "IN_TRANSIT") {
          if (!["GOING_TO_PICKUP", "PICKED_UP", "IN_TRANSIT"].includes(task.status)) return false;
        } else if (status && task.status !== status) return false;
        return true;
      }),
    [tasksLive, category, status],
  );

  const onMap = visible.filter((task) => task.pickup_lat != null && task.pickup_lng != null);

  return (
    <div className="relative">
      {!signedIn ? (
        <div className="border-b border-line bg-brand-50/60 px-4 py-3">
          <p className="font-display text-sm font-bold text-brand-700">
            حاجتك توصل مع أي حد رايح في سكتك
          </p>
          <p className="mt-1 text-[11px] leading-5 text-ink-soft">
            انشر اللي محتاجه، وحد من الناس اللي رايحة في نفس الاتجاه ياخده معاه. الدفع والاتفاق كله جوه عالماشي.
          </p>
          <div className="mt-2 flex gap-2">
            <Link href="/register" className="rounded-xl bg-brand-600 px-3 py-2 text-xs font-bold text-white">
              انشر مشوارك
            </Link>
            <button
              type="button"
              onClick={() => setView("list")}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold"
            >
              شوف المشاوير
            </button>
          </div>
        </div>
      ) : null}
      <div className="sticky top-0 z-40 border-b border-line bg-surface/95 px-3 py-2 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="flex rounded-full bg-sand p-1">
            <button
              type="button"
              onClick={() => setView("map")}
              className={`rounded-full px-4 py-2 text-xs font-semibold ${view === "map" ? "bg-surface text-brand-700 shadow-card" : "text-ink-soft"}`}
            >
              خريطة
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={`rounded-full px-4 py-2 text-xs font-semibold ${view === "list" ? "bg-surface text-brand-700 shadow-card" : "text-ink-soft"}`}
            >
              لستة
            </button>
          </div>
          <span className="num text-[11px] text-muted">
            {visible.length} مشوار على الخريطة{refreshedAt ? " · بيتحدّث" : ""}
          </span>
        </div>

        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          <select
            lang="ar"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="shrink-0 rounded-full border border-line bg-surface px-3 py-2 text-xs"
            aria-label="نوع المشوار"
          >
            <option value="">كل الأنواع</option>
            {categories.map((item) => (
              <option key={item.slug} value={item.slug}>
                {categoryLabel(item.slug, item.name_ar)}
              </option>
            ))}
          </select>
          <select
            lang="ar"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="shrink-0 rounded-full border border-line bg-surface px-3 py-2 text-xs"
            aria-label="حالة المشوار"
          >
            {STATUS_FILTERS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {view === "map" ? (
        <div className="h-[calc(100dvh-13rem)] w-full">
          <TaskMap tasks={onMap} className="h-full" live />
          {onMap.length === 0 ? (
            <p className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-2xl bg-surface/95 p-4 text-center text-sm text-ink-soft shadow-card">
              مفيش مشاوير على الخريطة بالفلتر ده. جرّب فلتر تاني، أو اعمل مشوارك إنت.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="container-page space-y-3 py-4">
          {visible.length === 0 ? (
            <div className="card p-6 text-center">
              <p className="font-display text-base font-bold">مفيش مشاوير هنا دلوقتي</p>
              <p className="mt-2 text-sm text-ink-soft">أول ما حد ينشر مشوار، هتلاقيه في اللستة دي.</p>
              <Link href="/tasks/new" className="mt-4 inline-block rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">
                انشر مشوارك
              </Link>
            </div>
          ) : (
            visible.map((task) => <TaskCard key={task.id} task={task} />)
          )}
        </div>
      )}

      {view === "map" ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 px-4">
          <Link
            href="/tasks/new"
            className="pointer-events-auto block rounded-2xl bg-brand-600 px-4 py-3 text-center text-sm font-bold text-white shadow-lift"
          >
            محتاج حاجة؟ انشر مشوارك
          </Link>
        </div>
      ) : null}

      <p className="sr-only">{STATUS_FILTERS.map((item) => statusLabel(item.value)).join("، ")}</p>
    </div>
  );
}
