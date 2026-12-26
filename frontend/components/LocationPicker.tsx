"use client";

import { useEffect, useState } from "react";
import { MapPicker } from "./MapPicker";
import { geoErrorMessage, getPosition, reverseGeocodePlace } from "@/lib/geo";
import { displayAddress, placeLine } from "@/lib/address";
import { RequestFailed, api } from "@/lib/client";

//: A pin is a point and what the map calls it: the place's own name when it has
//: one, and the address either way.
export type Pin = { lat: number; lng: number; address: string; place?: string };

type SavedPlace = { id: number; label: string; address: string; lat: string; lng: string };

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
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  // The places this person reuses, so publishing is a tap instead of a map.
  useEffect(() => {
    api
      .get("/api/v1/auth/me/addresses/")
      .then((data) => setSaved((data as SavedPlace[]) ?? []))
      .catch(() => setSaved([]));
  }, []);

  function usePlace(place: SavedPlace) {
    onChange({ lat: Number(place.lat), lng: Number(place.lng), address: place.address });
    setNotice(null);
  }

  async function savePlace(event: React.FormEvent) {
    event.preventDefault();
    if (!value || !name.trim()) return;
    setSaving(true);
    setSaveError(null);
    try {
      const created = (await api.post("/api/v1/auth/me/addresses/", {
        label: name.trim(),
        address: value.address || "موقع على الخريطة",
        lat: value.lat.toFixed(6),
        lng: value.lng.toFixed(6),
      })) as SavedPlace;
      setSaved((current) => [created, ...current]);
      setName("");
    } catch (caught) {
      setSaveError(caught instanceof RequestFailed ? caught.message : "المكان ماحفظش. جرّب تاني.");
    } finally {
      setSaving(false);
    }
  }

  async function useMyLocation() {
    setLocating(true);
    setNotice(null);
    try {
      const position = await getPosition();
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const resolved = await reverseGeocodePlace(lat, lng);
      onChange({ lat, lng, address: resolved.label, place: resolved.place });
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
          {value ? placeLine(value.place, value.address).title : "لسه محددتش المكان"}
        </p>
        {value && value.place && value.address ? (
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-muted">
            {displayAddress(value.address)}
          </p>
        ) : null}
        {value ? (
          <p className="num mt-1 text-[10px] text-muted">
            {value.lat.toFixed(5)} , {value.lng.toFixed(5)}
          </p>
        ) : hint ? (
          <p className="mt-1 text-[11px] leading-5 text-muted">{hint}</p>
        ) : null}

          {saved.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {saved.map((place) => (
              <button
                key={place.id}
                type="button"
                onClick={() => usePlace(place)}
                className="rounded-full border border-brand-300 bg-surface px-2.5 py-1 text-[11px] font-semibold text-brand-700"
              >
                {place.label}
              </button>
            ))}
          </div>
        ) : null}

      <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex-1 rounded-xl bg-brand-600 px-3 py-2.5 text-xs font-bold"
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

        {value && saved.every((place) => place.address !== value.address) ? (
          saving ? (
            <form onSubmit={savePlace} className="mt-2 flex gap-2">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="اسم المكان، زي البيت"
                maxLength={40}
                className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-2.5 py-2 text-[11px]"
                aria-label="اسم المكان المحفوظ"
              />
              <button
                type="submit"
                disabled={!name.trim()}
                className="rounded-xl bg-brand-600 px-2.5 py-2 text-[11px] font-bold disabled:opacity-60"
              >
                احفظ
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setSaving(true)}
              className="mt-2 text-[11px] font-semibold text-brand-700 underline"
            >
              احفظ المكان ده للمرة الجاية
            </button>
          )
        ) : null}
        {saveError ? <p className="mt-1 text-[11px] text-red-700">{saveError}</p> : null}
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
