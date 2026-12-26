"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Category, Task } from "@/lib/types";
import { TaskMap } from "./TaskMap";
import { TaskCard } from "./TaskCard";
import { categoryLabel, statusLabel } from "@/lib/labels";
import { LatestGate } from "@/lib/latest";
import { RADIUS_LADDER_KM, hasPoint, nextRadius, radiusFor, withinRadius } from "@/lib/nearby";
import { useMyPosition } from "@/lib/useMyPosition";

type MapTask = Task;

const STATUS_FILTERS = [
  { value: "", label: "كل الطلبات" },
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
  const router = useRouter();
  const [live, setLive] = useState<MapTask[]>(tasks);
  const [view, setView] = useState<"map" | "list">("map");
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");

  const { fix, status: positionStatus, error: positionError, request: requestPosition } = useMyPosition();
  const position = useMemo(() => (fix ? { lat: fix.lat, lng: fix.lng } : null), [fix]);

  const [radiusKm, setRadiusKm] = useState<number>(RADIUS_LADDER_KM[0]);
  const [radiusPickedByHand, setRadiusPickedByHand] = useState(false);
  const [filterOn, setFilterOn] = useState(true);

  //: Every refresh carries a token. A response only lands when it belongs to the
  //: newest request, so an older, slower answer cannot replace a newer one.
  const gate = useRef(new LatestGate());

  const refresh = useCallback(async () => {
    const token = gate.current.begin();
    setRefreshing(true);
    try {
      const response = await fetch("/api/v1/tasks/?page_size=60", {
        headers: { accept: "application/json" },
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as { results?: MapTask[] };
      if (!gate.current.accept(token)) return;
      if (Array.isArray(data.results)) {
        setLive(data.results);
      }
    } catch {
      /* a failed refresh leaves the last good list on screen */
    } finally {
      if (gate.current.accept(token)) setRefreshing(false);
    }
  }, []);

  // The page arrives with its own list; a later fetch replaces it.
  useEffect(() => {
    setLive(tasks);
  }, [tasks]);

  //: A new position is a new question, so it re-queries. The list on screen
  //: stays until the answer arrives.
  useEffect(() => {
    if (!position) return;
    void refresh();
  }, [position, refresh]);

  useEffect(() => {
    const id = window.setInterval(() => void refresh(), 30000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const visible = useMemo(
    () =>
      live.filter((task) => {
        if (category && task.category_slug !== category) return false;
        if (status === "IN_TRANSIT") {
          if (!["GOING_TO_PICKUP", "PICKED_UP", "IN_TRANSIT"].includes(task.status)) return false;
        } else if (status && task.status !== status) return false;
        return true;
      }),
    [live, category, status],
  );

  const withPoint = useMemo(() => visible.filter(hasPoint), [visible]);

  //: The radius starts from what is available, not from a fixed 5 km: if the
  //: nearest task is 8 km away the map opens at 10, not on an empty circle.
  useEffect(() => {
    if (!position || radiusPickedByHand) return;
    setRadiusKm(radiusFor(withPoint, position, RADIUS_LADDER_KM[0]));
  }, [position, withPoint, radiusPickedByHand]);

  const nearby = useMemo(
    () => (position ? withinRadius(withPoint, position, radiusKm) : []),
    [withPoint, position, radiusKm],
  );

  const shown = filterOn && position ? nearby : withPoint;

  const widen = useCallback(() => {
    setRadiusPickedByHand(true);
    setRadiusKm((current) => nextRadius(current));
  }, []);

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
              اطلب حاجتك
            </Link>
            <button
              type="button"
              onClick={() => setView("list")}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold"
            >
              شوف الطلبات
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
            {shown.length} طلب على الخريطة
            {filterOn && position && withPoint.length !== shown.length ? ` · من إجمالي ${withPoint.length}` : ""}
            {refreshing ? " · بيتحدّث" : ""}
          </span>
        </div>

        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          <select
            lang="ar"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="shrink-0 rounded-full border border-line bg-surface px-3 py-2 text-xs"
            aria-label="نوع الطلب"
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
            aria-label="حالة الطلب"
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
          <TaskMap
            tasks={shown}
            allCount={withPoint.length}
            nearbyCount={nearby.length}
            position={position}
            positionAccuracy={fix?.accuracy ?? null}
            positionStatus={positionStatus}
            positionError={positionError}
            radiusKm={radiusKm}
            filterOn={filterOn && Boolean(position)}
            onToggleFilter={() => setFilterOn((current) => !current)}
            onWiden={widen}
            onRequestPosition={requestPosition}
            //: The card's "شوف تفاصيل الطلب" had no handler wired to it, so the
            //: button did nothing at all on the live map.
            onOpen={(task) => router.push(`/tasks/${task.id}`)}
            className="h-full"
            live
          />
        </div>
      ) : (
        <div className="container-page space-y-3 py-4">
          {shown.length === 0 ? (
            <div className="card p-6 text-center">
              <p className="font-display text-base font-bold">
                {position && filterOn ? `مفيش طلبات في ${radiusKm} كم من مكانك` : "مفيش طلبات هنا دلوقتي"}
              </p>
              <p className="mt-2 text-sm text-ink-soft">
                {position && filterOn && withPoint.length > 0
                  ? `في ${withPoint.length} طلب بره الدايرة. وسّع المسافة وشوفهم.`
                  : "أول ما حد ينشر طلب، هتلاقيه في اللستة دي."}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {position && filterOn && withPoint.length > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={widen}
                      className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
                    >
                      وسّع لـ {nextRadius(radiusKm)} كم
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterOn(false)}
                      className="rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold"
                    >
                      وريني الكل
                    </button>
                  </>
                ) : (
                  <Link
                    href="/tasks/new"
                    className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
                  >
                    اطلب حاجتك
                  </Link>
                )}
              </div>
            </div>
          ) : (
            shown.map((task) => <TaskCard key={task.id} task={task} />)
          )}
        </div>
      )}

      {view === "map" ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 px-4">
          <Link
            href="/tasks/new"
            className="pointer-events-auto block rounded-2xl bg-brand-600 px-4 py-3 text-center text-sm font-bold text-white shadow-lift"
          >
            محتاج حاجة؟ اطلب حاجتك
          </Link>
        </div>
      ) : null}

      <p className="sr-only">{STATUS_FILTERS.map((item) => statusLabel(item.value)).join("، ")}</p>
    </div>
  );
}
