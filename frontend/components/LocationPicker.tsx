"use client";

import { useState } from "react";
import { MapPicker } from "./MapPicker";
import { geoErrorMessage, getPosition, reverseGeocode } from "@/lib/geo";

export type Pin = { lat: number; lng: number; address: string };

/**
 * The place a task starts or ends at. One tap for "I am here", one tap to open
 * the map, and the map itself does the choosing with a pin fixed at its centre.
 */
export function LocationPicker({
  label,
  hint,
  value,
  onChange,
  onClear,
}: {
  label: string;
  hint?: string;
  value: Pin | null;
  onChange: (pin: Pin) => void;
  onClear?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function useMyLocation() {
    setLocating(true);
    setNotice(null);
    try {
      const position = await getPosition();
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const address = await reverseGeocode(lat, lng);
      onChange({ lat, lng, address });
    } catch (error) {
      setNotice(geoErrorMessage(error));
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">{label}</p>
        {onClear && value ? (
          <button type="button" onClick={onClear} className="text-[11px] text-muted underline">
            امسح
          </button>
        ) : null}
      </div>

      <div
        className={`rounded-2xl border p-3 ${
          value ? "border-brand-300 bg-brand-50/40" : "border-dashed border-line bg-surface"
        }`}
      >
        <p className={`text-sm leading-6 ${value ? "font-semibold text-ink" : "text-muted"}`}>
          {value ? value.address || "موقع محدد على الخريطة" : "لسه محددتش المكان"}
        </p>
        {value ? (
          <p className="num mt-1 text-[10px] text-muted">
            {value.lat.toFixed(5)} , {value.lng.toFixed(5)}
          </p>
        ) : hint ? (
          <p className="mt-1 text-[11px] leading-5 text-muted">{hint}</p>
        ) : null}

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex-1 rounded-xl bg-brand-600 px-3 py-2.5 text-xs font-bold text-white"
          >
            {value ? "غيّر المكان على الخريطة" : "حدد على الخريطة"}
          </button>
          <button
            type="button"
            onClick={useMyLocation}
            disabled={locating}
            className="flex items-center gap-1.5 rounded-xl border border-line bg-sand px-3 py-2.5 text-xs font-bold disabled:opacity-70"
          >
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1D6FF2] ring-2 ring-white" />
            {locating ? "بنجيب مكانك…" : "مكاني"}
          </button>
        </div>

        {notice ? (
          <p className="mt-2 rounded-xl bg-surface px-3 py-2 text-[11px] leading-5 text-ink-soft">{notice}</p>
        ) : null}
      </div>

      <MapPicker
        open={open}
        label={label}
        hint={hint}
        initial={value}
        onClose={() => setOpen(false)}
        onConfirm={onChange}
      />
    </div>
  );
}
