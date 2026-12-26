"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Circle, CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Task } from "@/lib/types";
import { compactMoney } from "@/lib/format";
import { taskPrice } from "@/lib/money";
import { statusLabel } from "@/lib/labels";
import { reverseGeocode, type LatLng } from "@/lib/geo";
import { fixMoved, type Fix } from "@/lib/latest";
import { hasPoint, nextRadius } from "@/lib/nearby";
import type { PositionStatus } from "@/lib/useMyPosition";

const CAIRO: [number, number] = [30.0444, 31.2357];
const PANEL_KEY = "3lmashy.mapPanel";

//: One colour on the map: the accent. Four category colours on black turned the
//: pins into a fruit stand, and the pin is a price, not a category.
function colorFor(_task: Task): string {
  return "var(--accent)";
}

export type MapTask = Task;

type Cluster = { lat: number; lng: number; tasks: MapTask[] };

function clusterTasks(tasks: MapTask[], zoom: number): Cluster[] {
  const cell = zoom >= 16 ? 0 : zoom >= 14 ? 0.002 : zoom >= 12 ? 0.01 : zoom >= 10 ? 0.05 : zoom >= 8 ? 0.2 : 0.8;
  if (cell === 0)
    return tasks.map((task) => ({ lat: Number(task.pickup_lat), lng: Number(task.pickup_lng), tasks: [task] }));
  const buckets = new Map<string, Cluster>();
  for (const task of tasks) {
    const lat = Number(task.pickup_lat);
    const lng = Number(task.pickup_lng);
    const key = `${Math.round(lat / cell)}:${Math.round(lng / cell)}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.tasks.push(task);
      existing.lat = (existing.lat * (existing.tasks.length - 1) + lat) / existing.tasks.length;
      existing.lng = (existing.lng * (existing.tasks.length - 1) + lng) / existing.tasks.length;
    } else {
      buckets.set(key, { lat, lng, tasks: [task] });
    }
  }
  return Array.from(buckets.values());
}

/**
 * The map itself, plus the one strip that describes it.
 *
 * The position it draws, the radius it applies and the number it prints all
 * come from the props, which come from one hook in the parent. Nothing here
 * reads the geolocation API, so a new fix cannot move the dot while the count
 * stays behind on the old place.
 */
export function TaskMap({
  tasks,
  allCount,
  nearbyCount,
  position,
  positionAccuracy,
  positionStatus,
  positionError,
  radiusKm,
  radiusMax,
  widenNote,
  onShowList,
  filterOn,
  onToggleFilter,
  onWiden,
  onRequestPosition,
  onOpen,
  className = "",
  live = false,
}: {
  tasks: MapTask[];
  allCount: number;
  nearbyCount: number;
  position: LatLng | null;
  positionAccuracy: number | null;
  positionStatus: PositionStatus;
  positionError: string | null;
  radiusKm: number;
  radiusMax: boolean;
  widenNote: string | null;
  onShowList: () => void;
  filterOn: boolean;
  onToggleFilter: () => void;
  onWiden: () => void;
  onRequestPosition: () => Promise<Fix | null>;
  onOpen?: (task: MapTask) => void;
  className?: string;
  live?: boolean;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const placesLayer = useRef<LayerGroup | null>(null);
  const [places, setPlaces] = useState<Array<{ name: string; lat: number; lng: number; kind: string }>>([]);
  const [pickedPlace, setPickedPlace] = useState<string | null>(null);
  const dot = useRef<CircleMarker | null>(null);
  const halo = useRef<Circle | null>(null);
  const follow = useRef(true);
  const fitKey = useRef<string>("");
  const [zoom, setZoom] = useState(11);
  const [active, setActive] = useState<MapTask | null>(null);
  const [centre, setCentre] = useState<LatLng | null>(null);
  const [address, setAddress] = useState("");
  const [resolving, setResolving] = useState(false);
  //: The strip covers the bottom of the map. It has to be closable, or the map a
  //: person came for is the part he cannot see.
  const [panelOpen, setPanelOpen] = useState(true);

  const located = useMemo(() => tasks.filter(hasPoint), [tasks]);

  // Map shell: created once. No geolocation here; the position arrives as a prop.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !container.current || map.current) return;
      const instance = L.map(container.current, {
        center: CAIRO,
        zoom: 11,
        zoomControl: false,
        attributionControl: true,
      });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(instance);
      L.control.zoom({ position: "bottomleft" }).addTo(instance);
      layer.current = L.layerGroup().addTo(instance);
      placesLayer.current = L.layerGroup().addTo(instance);
      instance.on("zoomend", () => setZoom(instance.getZoom()));
      instance.on("dragstart", () => {
        //: Moving the map by hand means the person is looking somewhere else on
        //: purpose, so a later fix must not drag the view back.
        follow.current = false;
      });
      instance.on("moveend", () => {
        const next = instance.getCenter();
        setCentre({ lat: next.lat, lng: next.lng });
      });
      //: Places only make sense when the map is close enough that a person could
      //: walk to one: below that the dots are noise on a city-wide view.
      const loadPlaces = async () => {
        if (!instance.getZoom() || instance.getZoom() < 14) {
          setPlaces([]);
          return;
        }
        const bounds = instance.getBounds();
        const bbox = [
          bounds.getSouth().toFixed(5),
          bounds.getWest().toFixed(5),
          bounds.getNorth().toFixed(5),
          bounds.getEast().toFixed(5),
        ].join(",");
        try {
          const response = await fetch(`/api/places?bbox=${bbox}`);
          if (!response.ok) return;
          const data = (await response.json()) as { places?: typeof places };
          setPlaces(data.places ?? []);
        } catch {
          /* no places is not an error worth a message */
        }
      };
      instance.on("moveend", loadPlaces);
      instance.on("zoomend", loadPlaces);
      window.setTimeout(loadPlaces, 800);
      map.current = instance;
      setZoom(instance.getZoom());
      requestAnimationFrame(() => instance.invalidateSize());
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
      dot.current = null;
      halo.current = null;
    };
  }, []);

  // The blue dot is the position in use. When it moves, the map follows it
  // unless the person has taken the map somewhere by hand.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !map.current) return;
      if (!position) return;
      if (!dot.current) {
        dot.current = L.circleMarker([position.lat, position.lng], {
          radius: 7,
          color: "#ffffff",
          weight: 3,
          fillColor: "#1D6FF2",
          fillOpacity: 1,
        }).addTo(map.current);
        halo.current = L.circle([position.lat, position.lng], {
          radius: 60,
          color: "#1D6FF2",
          weight: 1,
          opacity: 0.35,
          fillColor: "#1D6FF2",
          fillOpacity: 0.1,
        }).addTo(map.current);
      } else {
        dot.current.setLatLng([position.lat, position.lng]);
        halo.current?.setLatLng([position.lat, position.lng]);
      }
      if (follow.current && filterOn) {
        const here = map.current.getCenter();
        const mapIsElsewhere = fixMoved(
          { lat: here.lat, lng: here.lng, accuracy: 0, at: 0 },
          { lat: position.lat, lng: position.lng, accuracy: 0, at: 0 },
          300,
        );
        if (mapIsElsewhere) {
          map.current.setView([position.lat, position.lng], Math.max(map.current.getZoom(), 13), {
            animate: true,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [position, filterOn]);

  // The places around the view: a small dot and a name, so a person can say
  // "من صيدلية النور" instead of typing an address.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !placesLayer.current) return;
      placesLayer.current.clearLayers();
      for (const place of places) {
        try {
          const marker = L.marker([place.lat, place.lng], {
            icon: L.divIcon({
              className: "map-place",
              html: `<span>${place.name}</span>`,
              iconSize: [10, 10],
              iconAnchor: [5, 5],
            }),
          });
          marker.on("click", () => {
            setPickedPlace(place.name);
            setAddress(place.name);
            map.current?.setView([place.lat, place.lng], Math.max(map.current.getZoom(), 16));
            setCentre({ lat: place.lat, lng: place.lng });
          });
          placesLayer.current?.addLayer(marker);
        } catch {
          /* one bad place does not take the layer */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [places]);

  // The address under the pin, refreshed whenever the map settles.
  useEffect(() => {
    if (!live || !centre) return;
    let cancelled = false;
    setResolving(true);
    const timer = window.setTimeout(async () => {
      const label = await reverseGeocode(centre.lat, centre.lng);
      if (cancelled) return;
      setAddress(label);
      setResolving(false);
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [live, centre]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !layer.current) return;
      layer.current.clearLayers();
      if (located.length > 0 && map.current) {
        const key = located.map((task) => task.id).join(",");
        //: Fit only when the map is not following the person: a radius view is
        //: centred on them, and a view they dragged stays where they put it.
        if (fitKey.current !== key && follow.current && (!position || !filterOn)) {
          const points = located.map(
            (task) => [Number(task.pickup_lat), Number(task.pickup_lng)] as [number, number],
          );
          const bounds = L.latLngBounds(points);
          const spanLat = bounds.getNorth() - bounds.getSouth();
          const spanLng = bounds.getEast() - bounds.getWest();
          if (spanLat > 0.5 || spanLng > 0.8) {
            map.current.setView(CAIRO, 10, { animate: false });
          } else {
            map.current.fitBounds(bounds.pad(0.3), { animate: false });
          }
          fitKey.current = key;
        }
      }
      for (const cluster of clusterTasks(located, zoom)) {
        //: One bad coordinate must not take the rest of the map with it: an
        //: invalid point throws inside Leaflet and used to leave the layer
        //: empty, which looked exactly like "every task disappeared".
        try {
          if (cluster.tasks.length === 1) {
            const task = cluster.tasks[0];
            const marker = L.marker([cluster.lat, cluster.lng], {
              icon: L.divIcon({
                className: "map-pin",
                html: `<span style="--pin:${colorFor(task)}"><b>${compactMoney(task.order_value_piasters)}</b></span>`,
                iconSize: [64, 30],
                iconAnchor: [32, 30],
              }),
            });
            marker.on("click", () => setActive(task));
            layer.current?.addLayer(marker);
          } else {
            const count = cluster.tasks.length;
            const marker = L.marker([cluster.lat, cluster.lng], {
              icon: L.divIcon({
                className: "map-cluster",
                html: `<span><b>${count}</b><i>طلب</i></span>`,
                iconSize: [56, 56],
                iconAnchor: [28, 28],
              }),
            });
            marker.on("click", () => map.current?.setView([cluster.lat, cluster.lng], Math.min(zoom + 2, 16)));
            layer.current?.addLayer(marker);
          }
        } catch {
          /* skip the point rather than the whole layer */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [located, zoom, position, filterOn]);

  //: Reopening the map should keep the strip as he left it.
  useEffect(() => {
    try {
      setPanelOpen(window.sessionStorage.getItem(PANEL_KEY) !== "closed");
    } catch {
      /* no storage: the panel starts open */
    }
  }, []);

  function setPanel(open: boolean) {
    setPanelOpen(open);
    try {
      window.sessionStorage.setItem(PANEL_KEY, open ? "open" : "closed");
    } catch {
      /* storage refused: the choice still applies for this visit */
    }
  }

  async function recenter() {
    follow.current = true;
    //: Move the map to the point the browser just gave us. Waiting for a state
    //: change instead is how this button used to do nothing at all.
    const fix = await onRequestPosition();
    if (fix && map.current) {
      map.current.setView([fix.lat, fix.lng], Math.max(map.current.getZoom(), 14), { animate: true });
    }
  }

  const nearText = position
    ? filterOn
      ? nearbyCount > 0
        ? `${nearbyCount} طلب في ${radiusKm} كم من مكانك`
        : `مفيش طلبات في ${radiusKm} كم من مكانك`
      : `${allCount} طلب على الخريطة · ${nearbyCount} في ${radiusKm} كم من مكانك`
    : positionStatus === "locating"
      ? "بندوّر على مكانك…"
      : "مكانك مش متاح دلوقتي";

  const nothingOnMap = located.length === 0;
  const nothingNear = !nothingOnMap && filterOn && nearbyCount === 0;

  return (
    <div className={`relative ${className}`}>
      <div ref={container} className="h-full w-full" aria-label="خريطة المشاوير" />

      {live ? (
        <>
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full">
            <svg width="34" height="44" viewBox="0 0 36 46" aria-hidden="true">
              <path
                d="M18 45C18 45 35 26.5 35 16.5C35 7.4 27.4 0 18 0C8.6 0 1 7.4 1 16.5C1 26.5 18 45 18 45Z"
                fill="var(--accent)"
                stroke="#ffffff"
                strokeWidth="2.5"
              />
              <circle cx="18" cy="16" r="6" fill="var(--on-accent)" />
            </svg>
          </div>
          <button
            type="button"
            onClick={recenter}
            disabled={positionStatus === "locating"}
            className="absolute right-3 top-3 z-[600] flex items-center gap-2 rounded-full bg-surface px-3 py-2 text-[11px] font-bold shadow-lift disabled:opacity-70"
          >
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1D6FF2] ring-2 ring-white" />
            {positionStatus === "locating" ? "بنجيب مكانك…" : "مكاني"}
          </button>
        </>
      ) : null}


      {nothingNear && !active ? (
        <div className="absolute inset-x-4 top-16 z-[700] rounded-2xl border border-line bg-surface/95 p-3 text-center shadow-card">
          <p className="text-sm font-bold">مفيش طلبات في {radiusKm} كم من مكانك</p>
          <p className="mt-1 text-[11px] text-ink-soft">
            في {allCount} طلب على الخريطة بره الدايرة. وسّع المسافة أو شوف الكل.
          </p>
          <div className="mt-2 flex justify-center gap-2">
            <button
              type="button"
              onClick={onWiden}
              className="rounded-xl bg-brand-600 px-3 py-2 text-[11px] font-bold"
            >
              وسّع لـ {nextRadius(radiusKm)} كم
            </button>
            <button
              type="button"
              onClick={onToggleFilter}
              className="rounded-xl border border-line bg-sand px-3 py-2 text-[11px] font-bold text-ink-soft"
            >
              وريني الكل
            </button>
          </div>
        </div>
      ) : null}

      {nothingOnMap && !active ? (
        <p className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-2xl bg-surface/95 p-4 text-center text-sm text-ink-soft shadow-card">
          مفيش طلبات على الخريطة بالفلتر ده. جرّب فلتر تاني، أو اطلب إنت.
        </p>
      ) : null}

      {active ? (
        <div className="fixed inset-x-3 bottom-20 z-[1200]">
          <div className="rounded-2xl border border-line bg-surface p-3 shadow-lift">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold">{active.title}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {active.category_name_ar} · {statusLabel(active.status)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActive(null)}
                className="rounded-full px-2 py-1 text-xs text-muted"
                aria-label="اقفل الكارت"
              >
                ✕
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="num text-sm font-bold">{compactMoney(taskPrice(active, "customer").value)}</span>
              <button
                type="button"
                onClick={() => onOpen?.(active)}
                className="rounded-xl bg-brand-600 px-3 py-2 text-xs font-semibold"
              >
                شوف تفاصيل الطلب
              </button>
            </div>
          </div>
        </div>
      ) : live && !panelOpen ? (
        <div className="fixed inset-x-3 bottom-20 z-[1200]">
          <button
            type="button"
            onClick={() => setPanel(true)}
            className="flex w-full items-center justify-between rounded-full border border-line bg-surface/95 px-4 py-2.5 text-xs font-bold shadow-lift backdrop-blur"
          >
            <span className="num text-muted">{allCount === 0 ? "مفيش طلبات على الخريطة" : nearText}</span>
            <span className="text-brand-700">اعرض البانر</span>
          </button>
        </div>
      ) : live ? (
        <div className="fixed inset-x-3 bottom-20 z-[1200]">
          <div className="rounded-2xl border border-line bg-surface p-3 shadow-lift">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-semibold text-muted">المكان اللي تحت الدبوس</p>
              <button
                type="button"
                onClick={() => setPanel(false)}
                className="-mt-1 rounded-full px-2 py-0.5 text-xs text-muted hover:bg-sand-deep"
                aria-label="اقفل البانر وشوف الخريطة"
              >
                ✕
              </button>
            </div>
            <p className="mt-0.5 text-sm font-bold leading-6">
              {resolving ? "بندوّر على اسم المكان…" : pickedPlace || address || "حرّك الخريطة عشان تختار مكان"}
            </p>
            {/* Every outcome of asking for the position says something here:
                locating, located, refused with the browser's reason, and
                unavailable. A button that does nothing is worse than an error. */}
            <div className="mt-1.5 flex items-start gap-1.5">
              <span
                className={`mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                  positionStatus === "ready"
                    ? "bg-brand-600"
                    : positionStatus === "locating"
                      ? "bg-[#1D6FF2]"
                      : positionStatus === "error"
                        ? "bg-saffron-600"
                        : "bg-muted"
                }`}
              />
              <p className="text-[11px] leading-5 text-ink-soft">
                {widenNote
                  ? widenNote
                  : positionStatus === "locating"
                  ? "بندوّر على مكانك…"
                  : positionStatus === "error"
                    ? positionError || "مقدرناش نحدد مكانك دلوقتي."
                    : positionStatus === "ready" && position
                      ? `مكانك اتحدد${positionAccuracy ? ` · دقة ±${Math.round(positionAccuracy)} م` : ""}`
                      : "مكانك مش متحدد لسه — دوس على «مكاني»."}
              </p>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
              <span className="num text-xs text-muted">
                {allCount === 0 ? "مفيش طلبات على الخريطة في مصر دلوقتي" : nearText}
              </span>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={recenter}
                  disabled={positionStatus === "locating"}
                  className="btn btn-secondary btn-sm disabled:opacity-60"
                >
                  {positionStatus === "locating" ? "بنجيب…" : positionStatus === "error" ? "جرّب تاني" : "مكاني"}
                </button>
                {allCount === 0 ? (
                  <button type="button" onClick={onShowList} className="btn btn-primary btn-sm">
                    شوف اللستة
                  </button>
                ) : radiusMax ? (
                  <button
                    type="button"
                    disabled
                    title={`أوسع مسافة ${radiusKm} كم`}
                    className="btn btn-secondary btn-sm cursor-not-allowed opacity-60"
                  >
                    أوسع مسافة {radiusKm} كم
                  </button>
                ) : (
                  <button type="button" onClick={onWiden} className="btn btn-primary btn-sm">
                    وسّع لـ {nextRadius(radiusKm)} كم
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleFilter}
                  className={`btn btn-sm ${filterOn ? "btn-secondary" : "btn-primary"}`}
                >
                  {filterOn ? "الكل" : "الأقرب"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
