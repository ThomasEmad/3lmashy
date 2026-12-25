"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Circle, CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Task } from "@/lib/types";
import { compactMoney } from "@/lib/format";
import { statusLabel } from "@/lib/labels";
import { distanceKm, geoErrorMessage, getPosition, reverseGeocode } from "@/lib/geo";

const CAIRO: [number, number] = [30.0444, 31.2357];
const NEARBY_KM = 5;

const CATEGORY_COLORS: Record<string, string> = {
  delivery: "#0E6B5B",
  shopping: "#B4651A",
  errand: "#2F6F9F",
  custom: "#6B4E9B",
};

function colorFor(task: Task): string {
  return CATEGORY_COLORS[task.category_slug] ?? "#0E6B5B";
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

export function TaskMap({
  tasks,
  onOpen,
  className = "",
  live = false,
}: {
  tasks: MapTask[];
  onOpen?: (task: MapTask) => void;
  className?: string;
  live?: boolean;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const dot = useRef<CircleMarker | null>(null);
  const halo = useRef<Circle | null>(null);
  const watch = useRef<number | null>(null);
  const centredOnUser = useRef(false);
  const [zoom, setZoom] = useState(11);
  const [active, setActive] = useState<MapTask | null>(null);
  const [centre, setCentre] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress] = useState("");
  const [resolving, setResolving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [nearbyOnly, setNearbyOnly] = useState(false);
  const fitKey = useRef<string>("");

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
      instance.on("zoomend", () => setZoom(instance.getZoom()));
      instance.on("moveend", () => {
        const next = instance.getCenter();
        setCentre({ lat: next.lat, lng: next.lng });
      });
      map.current = instance;
      setZoom(instance.getZoom());
      requestAnimationFrame(() => instance.invalidateSize());

      if (live && navigator.geolocation) {
        const blue = L.circleMarker(CAIRO, {
          radius: 7,
          color: "#ffffff",
          weight: 3,
          fillColor: "#1D6FF2",
          fillOpacity: 1,
        }).addTo(instance);
        const circle = L.circle(CAIRO, {
          radius: 60,
          color: "#1D6FF2",
          weight: 1,
          opacity: 0.35,
          fillColor: "#1D6FF2",
          fillOpacity: 0.1,
        }).addTo(instance);
        dot.current = blue;
        halo.current = circle;
        watch.current = navigator.geolocation.watchPosition(
          (position) => {
            const point: [number, number] = [position.coords.latitude, position.coords.longitude];
            blue.setLatLng(point);
            circle.setLatLng(point);
            circle.setRadius(Math.max(25, Math.min(position.coords.accuracy || 40, 400)));
            if (!centredOnUser.current) {
              centredOnUser.current = true;
              instance.setView(point, 13);
              setNotice(null);
            }
          },
          (error) => setNotice(geoErrorMessage(error)),
          { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 },
        );
      }
    })();
    return () => {
      cancelled = true;
      if (watch.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
      }
      map.current?.remove();
      map.current = null;
      layer.current = null;
      dot.current = null;
      halo.current = null;
    };
  }, [live]);

  const located = useMemo(
    () => tasks.filter((task) => task.pickup_lat != null && task.pickup_lng != null),
    [tasks],
  );

  const nearCount = useMemo(() => {
    if (!centre) return 0;
    return located.filter(
      (task) => distanceKm(centre, { lat: Number(task.pickup_lat), lng: Number(task.pickup_lng) }) <= NEARBY_KM,
    ).length;
  }, [centre, located]);

  const shown = useMemo(() => {
    if (!live || !nearbyOnly || !centre) return located;
    return located.filter(
      (task) => distanceKm(centre, { lat: Number(task.pickup_lat), lng: Number(task.pickup_lng) }) <= NEARBY_KM,
    );
  }, [live, nearbyOnly, centre, located]);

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
      if (shown.length > 0 && map.current) {
        const key = shown.map((task) => task.id).join(",");
        if (fitKey.current !== key && !centredOnUser.current) {
          const points = shown.map(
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
      for (const cluster of clusterTasks(shown, zoom)) {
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
              html: `<span><b>${count}</b><i>مشوار</i></span>`,
              iconSize: [56, 56],
              iconAnchor: [28, 28],
            }),
          });
          marker.on("click", () => map.current?.setView([cluster.lat, cluster.lng], Math.min(zoom + 2, 16)));
          layer.current?.addLayer(marker);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shown, zoom]);

  async function recenter() {
    setLocating(true);
    setNotice(null);
    try {
      const position = await getPosition();
      const point: [number, number] = [position.coords.latitude, position.coords.longitude];
      dot.current?.setLatLng(point);
      halo.current?.setLatLng(point);
      centredOnUser.current = true;
      map.current?.setView(point, 14);
      setCentre({ lat: point[0], lng: point[1] });
    } catch (error) {
      setNotice(geoErrorMessage(error));
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className={`relative ${className}`}>
      <div ref={container} className="h-full w-full" aria-label="خريطة المشاوير" />

      {live ? (
        <>
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full">
            <svg width="34" height="44" viewBox="0 0 36 46" aria-hidden="true">
              <path
                d="M18 45C18 45 35 26.5 35 16.5C35 7.4 27.4 0 18 0C8.6 0 1 7.4 1 16.5C1 26.5 18 45 18 45Z"
                fill="#0E6B5B"
                stroke="#ffffff"
                strokeWidth="2.5"
              />
              <circle cx="18" cy="16" r="6" fill="#ffffff" />
            </svg>
          </div>
          <button
            type="button"
            onClick={recenter}
            disabled={locating}
            className="absolute right-3 top-3 z-[600] flex items-center gap-2 rounded-full bg-surface px-3 py-2 text-[11px] font-bold shadow-lift disabled:opacity-70"
          >
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1D6FF2] ring-2 ring-white" />
            {locating ? "بنجيب مكانك…" : "مكاني"}
          </button>
        </>
      ) : null}

      {notice && live && !active ? (
        <p className="absolute inset-x-3 bottom-32 z-[600] rounded-xl bg-surface/95 px-3 py-2 text-[11px] leading-5 text-ink-soft shadow-card">
          {notice}
        </p>
      ) : null}

      {active ? (
        <div className="absolute inset-x-3 bottom-3 z-[600]">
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
              <span className="num text-sm font-bold">{compactMoney(active.order_value_piasters)}</span>
              <button
                type="button"
                onClick={() => onOpen?.(active)}
                className="rounded-xl bg-brand-600 px-3 py-2 text-xs font-semibold text-white"
              >
                شوف تفاصيل المشوار
              </button>
            </div>
          </div>
        </div>
      ) : live ? (
        <div className="absolute inset-x-3 bottom-3 z-[600]">
          <div className="rounded-2xl border border-line bg-surface p-3 shadow-lift">
            <p className="text-[10px] font-semibold text-muted">المكان اللي تحت الدبوس</p>
            <p className="mt-0.5 text-sm font-bold leading-6">
              {resolving ? "بندوّر على اسم المكان…" : address || "حرّك الخريطة عشان تختار مكان"}
            </p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="num text-[11px] text-muted">
                {nearbyOnly ? `${shown.length} مشوار في ${NEARBY_KM} كم` : `${nearCount} مشوار في ${NEARBY_KM} كم حواليك`}
              </span>
              <button
                type="button"
                onClick={() => setNearbyOnly((current) => !current)}
                className={`rounded-xl px-3 py-2 text-[11px] font-bold ${
                  nearbyOnly ? "bg-brand-600 text-white" : "border border-line bg-sand text-ink-soft"
                }`}
              >
                {nearbyOnly ? "كل المشاوير" : "اعرض الأقرب"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
