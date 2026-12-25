"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Task } from "@/lib/types";
import { compactMoney } from "@/lib/format";
import { statusLabel } from "@/lib/labels";

const CAIRO: [number, number] = [30.0444, 31.2357];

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
  // Grid thinning: cell size in degrees shrinks as the map zooms in, so street
  // level always shows individual pins and city level shows counts.
  const cell = zoom >= 16 ? 0 : zoom >= 14 ? 0.002 : zoom >= 12 ? 0.01 : zoom >= 10 ? 0.05 : zoom >= 8 ? 0.2 : 0.8;
  if (cell === 0)
    return tasks.map((task) => ({
      lat: Number(task.pickup_lat),
      lng: Number(task.pickup_lng),
      tasks: [task],
    }));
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
}: {
  tasks: MapTask[];
  onOpen?: (task: MapTask) => void;
  className?: string;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const [zoom, setZoom] = useState(11);
  const [active, setActive] = useState<MapTask | null>(null);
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
      map.current = instance;
      setZoom(instance.getZoom());
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);

  const located = useMemo(
    () => tasks.filter((task) => task.pickup_lat != null && task.pickup_lng != null),
    [tasks],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !layer.current) return;
      layer.current.clearLayers();
      if (located.length > 0 && map.current) {
        const key = located.map((task) => task.id).join(",");
        if (fitKey.current !== key) {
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
  }, [located, zoom]);

  return (
    <div className={`relative ${className}`}>
      <div ref={container} className="h-full w-full" aria-label="خريطة المشاوير" />
      {active ? (
        <div className="absolute inset-x-3 bottom-3 z-[500]">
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
      ) : null}
    </div>
  );
}
