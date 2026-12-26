"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Circle, CircleMarker, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Pin } from "./LocationPicker";
import { geoErrorMessage, getPosition, reverseGeocodePlace, searchPlace, type PlaceHit } from "@/lib/geo";
import { placeLine } from "@/lib/address";

const CAIRO: [number, number] = [30.0444, 31.2357];
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/**
 * Choose a place the way ride-hailing apps do it: the pin stays still in the
 * middle of the screen and the map moves underneath it. Whatever sits under the
 * pin is the answer, and its address updates as the map moves.
 */
export function MapPicker({
  open,
  label,
  hint,
  initial,
  onClose,
  onConfirm,
}: {
  open: boolean;
  label: string;
  hint?: string;
  initial: Pin | null;
  onClose: () => void;
  onConfirm: (pin: Pin) => void;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const dotRef = useRef<CircleMarker | null>(null);
  const haloRef = useRef<Circle | null>(null);
  const watchRef = useRef<number | null>(null);
  const firstFix = useRef(true);
  const initialRef = useRef<Pin | null>(initial);
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress] = useState(initial?.address ?? "");
  //: The place's own name under the pin ("صيدلية العزبي"), empty on a street
  //: with no name. It is what the person on the ground will ask for.
  const [place, setPlace] = useState(initial?.place ?? "");
  //: A place chosen from the search list already has its name. The reverse
  //: lookup that follows the map settling knows the street but not always the
  //: building, so the chosen name is kept while the pin sits where it was put.
  const chosenRef = useRef<{ lat: number; lng: number; place: string } | null>(null);
  const [resolving, setResolving] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    // Set up front, not after a failure: on iPhone Safari the prompt itself may
    // never appear, and the person should not be left wondering why nothing
    // happened. The map works by typing an address or moving it by hand.
    typeof navigator !== "undefined" && !navigator.geolocation
      ? "المتصفح مش بيدينا مكانك. اكتب العنوان أو حرّك الخريطة وحدد مكانك بنفسك."
      : null,
  );
  const [located, setLocated] = useState(false);
  const [locating, setLocating] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [mounted, setMounted] = useState(false);

  // The picker lives inside the task form in the DOM. Rendered there, its
  // buttons and its search box belong to that form: pressing Enter in the
  // search submitted the task instead of searching, and the page lost whatever
  // had been typed. A portal puts the picker on the body, outside the form.
  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  // Build the map once per open, at the real size of the screen it fills.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const startPin = initialRef.current;
    const start: [number, number] = startPin ? [startPin.lat, startPin.lng] : CAIRO;

    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !container.current || mapRef.current) return;
      const instance = L.map(container.current, {
        center: start,
        zoom: startPin ? 16 : 12,
        zoomControl: false,
        attributionControl: true,
      });
      L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(instance);
      L.control.zoom({ position: "bottomleft" }).addTo(instance);
      instance.on("moveend", () => {
        const next = instance.getCenter();
        setCenter({ lat: next.lat, lng: next.lng });
      });
      //: Moved by hand means the person is choosing somewhere else: whatever
      //: name the search had no longer describes what is under the pin.
      instance.on("dragstart", () => {
        chosenRef.current = null;
      });
      const blue = L.circleMarker(start, {
        radius: 7,
        color: "#ffffff",
        weight: 3,
        fillColor: "#1D6FF2",
        fillOpacity: 1,
      });
      blue.addTo(instance);
      const halo = L.circle(start, {
        radius: 60,
        color: "#1D6FF2",
        weight: 1,
        opacity: 0.35,
        fillColor: "#1D6FF2",
        fillOpacity: 0.1,
      });
      halo.addTo(instance);
      dotRef.current = blue;
      haloRef.current = halo;
      mapRef.current = instance;
      setCenter({ lat: start[0], lng: start[1] });
      requestAnimationFrame(() => instance.invalidateSize());

      // No location request here on purpose. Safari only asks for permission
      // when the request comes from a real tap, and it can ignore one that does
      // not without showing anything at all - which looks like a dead map. The
      // watch starts from مكاني instead, and says so if the browser refuses.
    })();

    return () => {
      cancelled = true;
      if (watchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      firstFix.current = true;
      mapRef.current?.remove();
      mapRef.current = null;
      dotRef.current = null;
      haloRef.current = null;
    };
  }, [open]);

  // The address under the pin, refreshed as the map settles.
  useEffect(() => {
    if (!open || !center) return;
    let cancelled = false;
    setResolving(true);
    const timer = window.setTimeout(async () => {
      const resolved = await reverseGeocodePlace(center.lat, center.lng);
      if (cancelled) return;
      const chosen = chosenRef.current;
      const stillThere =
        chosen !== null &&
        Math.abs(chosen.lat - center.lat) < 0.0001 &&
        Math.abs(chosen.lng - center.lng) < 0.0001;
      setAddress(resolved.label);
      setPlace(resolved.place || (stillThere ? chosen!.place : ""));
      setResolving(false);
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, center]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const startWatch = useCallback(() => {
    if (watchRef.current !== null || typeof navigator === "undefined" || !navigator.geolocation) {
      return;
    }
    watchRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const point: [number, number] = [position.coords.latitude, position.coords.longitude];
        dotRef.current?.setLatLng(point);
        haloRef.current?.setLatLng(point);
        haloRef.current?.setRadius(Math.max(25, Math.min(position.coords.accuracy || 40, 400)));
      },
      (error) => setNotice(geoErrorMessage(error)),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  }, []);

  const recenter = useCallback(async () => {
    setLocating(true);
    setNotice(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setNotice("المتصفح ده مش بيدينا مكانك. دوّر على المكان بالاسم.");
      setSearchOpen(true);
      setLocating(false);
      return;
    }
    // Inside the tap, which is where Safari wants it.
    startWatch();
    try {
      const position = await getPosition();
      const point: [number, number] = [position.coords.latitude, position.coords.longitude];
      dotRef.current?.setLatLng(point);
      haloRef.current?.setLatLng(point);
      mapRef.current?.setView(point, 16);
      setCenter({ lat: point[0], lng: point[1] });
      setLocated(true);
    } catch (error) {
      setNotice(geoErrorMessage(error));
      setSearchOpen(true);
    } finally {
      setLocating(false);
    }
  }, [startWatch]);

  async function runSearch(event?: { preventDefault: () => void }) {
    event?.preventDefault();
    setSearching(true);
    try {
      setHits(await searchPlace(query));
    } finally {
      setSearching(false);
    }
  }

  function choose(hit: PlaceHit) {
    setHits([]);
    setQuery("");
    setAddress(hit.label);
    setPlace(hit.place ?? "");
    chosenRef.current = { lat: hit.lat, lng: hit.lng, place: hit.place ?? "" };
    mapRef.current?.setView([hit.lat, hit.lng], 17);
    setCenter({ lat: hit.lat, lng: hit.lng });
  }

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[1200] flex flex-col bg-surface" role="dialog" aria-modal="true" aria-label={label}>
      <div className="relative min-h-0 flex-1">
        <div ref={container} className="absolute inset-0" aria-hidden="true" />

        {/* The fixed pin: its tip marks the exact centre of the map. */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full">
          <svg width="36" height="46" viewBox="0 0 36 46" aria-hidden="true">
            <path
              d="M18 45C18 45 35 26.5 35 16.5C35 7.4 27.4 0 18 0C8.6 0 1 7.4 1 16.5C1 26.5 18 45 18 45Z"
              fill="#0E6B5B"
              stroke="#ffffff"
              strokeWidth="2.5"
            />
            <circle cx="18" cy="16" r="6" fill="#ffffff" />
          </svg>
        </div>
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/20 blur-[2px]" />

        <div className="absolute inset-x-0 top-0 z-[600] flex items-center justify-between gap-2 p-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-surface px-4 py-2 text-xs font-semibold shadow-card"
          >
            ✕ إلغاء
          </button>
          <span className="rounded-full bg-surface px-3 py-2 text-[11px] font-bold shadow-card">{label}</span>
        </div>

        <button
          type="button"
          onClick={recenter}
          disabled={locating}
          className="absolute bottom-3 left-3 z-[600] flex items-center gap-2 rounded-full bg-surface px-4 py-3 text-xs font-bold shadow-lift disabled:opacity-70"
        >
          <span className="inline-block h-3 w-3 rounded-full bg-[#1D6FF2] ring-2 ring-white" />
          {locating ? "بنجيب مكانك…" : "مكاني"}
        </button>
      </div>

      <div className="relative z-[700] max-h-[64vh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface px-4 pb-5 pt-2 shadow-lift">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        {hint ? <p className="text-[11px] text-muted">{hint}</p> : null}
        <p className="mt-1 min-h-[1.5rem] text-sm font-bold leading-6">
          {resolving ? "بندوّر على اسم المكان…" : placeLine(place, address).title}
        </p>
        <p className="min-h-[1.25rem] text-[11px] leading-5 text-muted">
          {resolving ? "" : place && address ? address : "حرّك الخريطة والدبوس هيثبت على المكان"}
        </p>
        {center ? (
          <p className="num text-[10px] text-muted">
            {center.lat.toFixed(5)} , {center.lng.toFixed(5)}
          </p>
        ) : null}

        {!located && !notice ? (
          <p className="mt-2 text-[11px] leading-5 text-muted">
            مش لازم نعرف مكانك. اكتب العنوان فوق، أو حرّك الخريطة والعلامة في النص هي مكانك.
          </p>
        ) : null}
        {notice ? (
          <p className="mt-2 rounded-xl bg-sand px-3 py-2 text-[11px] leading-5 text-ink-soft">{notice}</p>
        ) : null}

        {searchOpen ? (
          <div className="mt-2 space-y-2">
            <div className="flex gap-2">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  // This input lives inside the publish form. A nested form is
                  // not allowed in HTML, so Enter here used to submit the task
                  // instead of searching, and the customer got an error about a
                  // price they had not reached yet.
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.stopPropagation();
                    void runSearch();
                  }
                }}
                placeholder="اكتب اسم شارع أو مكان"
                className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => void runSearch()}
                disabled={searching}
                className="shrink-0 rounded-xl border border-line bg-sand px-3 py-2 text-xs font-semibold"
              >
                {searching ? "بيدوّر…" : "دوّر"}
              </button>
            </div>
            {hits.length > 0 ? (
              <ul className="max-h-36 overflow-y-auto rounded-xl border border-line text-xs">
                {hits.map((hit) => (
                  <li key={`${hit.lat}-${hit.lng}`}>
                    <button
                      type="button"
                      onClick={() => choose(hit)}
                      className="block w-full border-b border-line/60 px-3 py-2 text-right last:border-0"
                    >
                      <span className="block font-semibold">{hit.place || hit.label}</span>
                      {hit.place ? (
                        <span className="mt-0.5 block text-[11px] text-muted">{hit.label}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="mt-1 text-[11px] text-brand-700 underline"
          >
            مش لاقي المكان؟ دوّر عليه بالاسم
          </button>
        )}

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={recenter}
            disabled={locating}
            className="flex-1 rounded-xl border border-line bg-sand px-3 py-3 text-xs font-bold disabled:opacity-70"
          >
            {locating ? "بنجيب مكانك…" : "مكاني"}
          </button>
          <button
            type="button"
            disabled={!center}
            onClick={() => {
              if (!center) return;
              onConfirm({ lat: center.lat, lng: center.lng, address, place });
              onClose();
            }}
            className="flex-[2] rounded-xl bg-brand-600 px-4 py-3 text-sm font-bold disabled:bg-brand-300"
          >
            أكد المكان ده
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
