"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";

export type Pin = { lat: number; lng: number; address: string };

/**
 * Pick a place by pin, not by typing. Typing only searches the map; the
 * coordinates are what the task is stored with.
 */
export function LocationPicker({
  label,
  hint,
  value,
  fallback,
  onChange,
}: {
  label: string;
  hint?: string;
  value: Pin | null;
  fallback: [number, number];
  onChange: (pin: Pin) => void;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Array<{ label: string; lat: number; lng: number }>>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !container.current || map.current) return;
      const center: [number, number] = value ? [value.lat, value.lng] : fallback;
      const instance = L.map(container.current, { center, zoom: value ? 15 : 12, zoomControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(instance);
      const pin = L.marker(center, { draggable: true });
      pin.on("dragend", async () => {
        const position = pin.getLatLng();
        const address = await resolve(position.lat, position.lng);
        onChange({ lat: position.lat, lng: position.lng, address });
      });
      pin.addTo(instance);
      instance.on("click", async (event: { latlng: { lat: number; lng: number } }) => {
        const { lat, lng } = event.latlng;
        pin.setLatLng([lat, lng]);
        const address = await resolve(lat, lng);
        onChange({ lat, lng, address });
      });
      marker.current = pin;
      map.current = instance;
      setTimeout(() => instance.invalidateSize(), 250);
      const observer = new ResizeObserver(() => instance.invalidateSize());
      observer.observe(container.current);
      window.setTimeout(() => observer.disconnect(), 4000);
      if (!value) {
        const address = await resolve(center[0], center[1]);
        onChange({ lat: center[0], lng: center[1], address });
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (map.current && marker.current && value) {
      marker.current.setLatLng([value.lat, value.lng]);
    }
  }, [value]);

  async function resolve(lat: number, lng: number): Promise<string> {
    try {
      const response = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
      const data = (await response.json()) as { label?: string };
      return data.label ?? "";
    } catch {
      return "";
    }
  }

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (query.trim().length < 3) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
      const data = (await response.json()) as { hits?: Array<{ label: string; lat: number; lng: number }> };
      setHits(data.hits ?? []);
    } finally {
      setBusy(false);
    }
  }

  function choose(hit: { label: string; lat: number; lng: number }) {
    setHits([]);
    setQuery("");
    map.current?.setView([hit.lat, hit.lng], 16);
    marker.current?.setLatLng([hit.lat, hit.lng]);
    onChange({ lat: hit.lat, lng: hit.lng, address: hit.label });
  }

  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-semibold">{label}</p>
        {hint ? <p className="mt-0.5 text-[11px] text-muted">{hint}</p> : null}
      </div>

      <form onSubmit={search} className="flex gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="دوّر على شارع أو مكان (اختياري)"
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy}
          className="shrink-0 rounded-xl border border-line bg-sand px-3 py-2 text-xs font-semibold"
        >
          {busy ? "بيدوّر…" : "دوّر"}
        </button>
      </form>

      {hits.length > 0 ? (
        <ul className="max-h-40 overflow-y-auto rounded-xl border border-line bg-surface text-xs">
          {hits.map((hit) => (
            <li key={`${hit.lat}-${hit.lng}`}>
              <button
                type="button"
                onClick={() => choose(hit)}
                className="block w-full border-b border-line/60 px-3 py-2 text-right last:border-0"
              >
                {hit.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="h-52 overflow-hidden rounded-2xl border border-line">
        <div ref={container} className="h-full w-full" aria-label={label} />
      </div>

      <p className="text-[11px] text-ink-soft">
        {value ? (
          <>
            <span className="font-semibold">الدبوس:</span> {value.address || "بنحدد العنوان…"}
            <span className="num text-muted"> ({value.lat.toFixed(5)}, {value.lng.toFixed(5)})</span>
          </>
        ) : (
          "دوس على الخريطة عشان تحدد المكان."
        )}
      </p>
    </div>
  );
}
