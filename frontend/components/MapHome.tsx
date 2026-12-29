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

const RADIUS_KEY = "3lmashy.radius";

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
  openCount = null,
}: {
  tasks: MapTask[];
  categories: Category[];
  signedIn?: boolean;
  openCount?: number | null;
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
  const [widenNote, setWidenNote] = useState<string | null>(null);

  //: The radius a person chose lasts the session: reopening the map should not
  //: put him back inside a circle he already widened.
  useEffect(() => {
    try {
      const saved = Number(window.sessionStorage.getItem(RADIUS_KEY));
      if ((RADIUS_LADDER_KM as readonly number[]).includes(saved)) {
        setRadiusKm(saved);
        setRadiusPickedByHand(true);
      }
    } catch {
      /* private mode without storage: the default radius is fine */
    }
  }, []);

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

  //: A note about widening is about one press, not a permanent label.
  useEffect(() => {
    if (!widenNote) return;
    const id = window.setTimeout(() => setWidenNote(null), 6000);
    return () => window.clearTimeout(id);
  }, [widenNote]);

  const widen = useCallback(() => {
    const next = nextRadius(radiusKm);
    if (next === radiusKm) return;
    const before = nearby.length;
    const after = position ? withinRadius(withPoint, position, next).length : 0;
    setRadiusPickedByHand(true);
    setRadiusKm(next);
    try {
      window.sessionStorage.setItem(RADIUS_KEY, String(next));
    } catch {
      /* storage refused: the radius still applies for this visit */
    }
    //: Re-ask the server at the new radius rather than only redrawing.
    void refresh();
    setWidenNote(after === before ? `مفيش طلبات جديدة لحد ${next} كم` : null);
  }, [radiusKm, nearby.length, position, withPoint, refresh]);

  return (
    <div className="relative">
      {!signedIn ? (
        <div className="border-b border-line bg-brand-50/50 px-4 py-4">
          <h1 className="text-xl font-bold leading-snug">حاجتك توصل مع أي حد رايح في سكتك</h1>
          <p className="mt-1 text-sm text-ink-soft">
            انشر الطلب، وحد رايح في نفس الاتجاه ياخده معاه.
          </p>
          {openCount !== null && openCount > 0 ? (
            <p className="num mt-2 text-sm font-bold text-brand-700">
              {openCount} مشوار متاح دلوقتي على عالماشي
            </p>
          ) : null}
          <div className="mt-3 flex items-center gap-4">
            <Link href="/register" className="btn btn-primary">
              اطلب حاجتك
            </Link>
            <Link href="/login" className="btn btn-ghost">
              ادخل تشوف المشاوير
            </Link>
            <button
              type="button"
              onClick={() => setView("list")}
              className="text-sm font-bold text-brand-700 underline-offset-4 hover:underline"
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
              className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${view === "map" ? "bg-surface text-brand-700 shadow-card" : "text-ink-soft"}`}
            >
              خريطة
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${view === "list" ? "bg-surface text-brand-700 shadow-card" : "text-ink-soft"}`}
            >
              لستة
            </button>
          </div>
          <span className="num text-xs text-muted">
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
            className="field field-sm w-auto shrink-0"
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
            className="field field-sm w-auto shrink-0"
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

      {!signedIn ? (
        //: A visitor has no session, so the task API answers him nothing: the
        //: map under a hero that counts 25 open trips used to say «0 طلب على
        //: الخريطة», which reads as a dead site. The number stays - it is true -
        //: and the space where the map would be says how to see it.
        <div className="container-page py-6">
          <div className="card space-y-3 p-6 text-center">
            <h2 className="font-display text-base font-bold">الخريطة بتفتح بحساب</h2>
            <p className="text-sm leading-6 text-ink-soft">
              الطلبات اللي على الخريطة دي بتتشاف بعد ما تدخل، عشان اللي بينشر طلبه يبقى عارف مين شايفه.
              ادخل أو اعمل حساب في نص دقيقة، وهتلاقي المشاوير كلها قدامك.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link href="/login" className="btn btn-primary">
                ادخل تشوف المشاوير
              </Link>
              <Link href="/register" className="btn btn-ghost">
                اعمل حساب
              </Link>
            </div>
          </div>
        </div>
      ) : view === "map" ? (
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
            radiusMax={(RADIUS_LADDER_KM as readonly number[]).includes(radiusKm) && nextRadius(radiusKm) === radiusKm}
            widenNote={widenNote}
            onShowList={() => setView("list")}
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
                      className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold"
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
                    className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold"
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

      <p className="sr-only">{STATUS_FILTERS.map((item) => statusLabel(item.value)).join("، ")}</p>
    </div>
  );
}
