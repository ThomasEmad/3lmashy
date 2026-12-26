/**
 * Browser location and address lookup.
 *
 * Geolocation only works on HTTPS (or localhost); on the deployed site it does.
 * A refused permission is a normal answer here, not an error to hide: the
 * picker falls back to searching by name and says why in Arabic.
 */

export type LatLng = { lat: number; lng: number };
export type PlaceHit = { label: string; lat: number; lng: number; place?: string };

export function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("unsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 5000,
    });
  });
}

export function geoErrorMessage(error: unknown): string {
  const code = (error as { code?: number } | null)?.code;
  if (code === 1) {
    return "مش مسموح لنا نعرف مكانك. من إعدادات المتصفح اسمح بالموقع، أو دوّر على المكان بالاسم.";
  }
  if (code === 3) {
    return "مكانك بياخد وقت ومش راضي يوصل. جرّب تاني أو دوّر على المكان بالاسم.";
  }
  return "مقدرناش نحدد مكانك دلوقتي. جرّب تاني أو دوّر على المكان بالاسم.";
}

/** The address under a pin, and the place's own name when the map has one. */
export type ResolvedPlace = { label: string; place: string };

export async function reverseGeocodePlace(lat: number, lng: number): Promise<ResolvedPlace> {
  try {
    const response = await fetch(`/api/geocode?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`);
    if (!response.ok) return { label: "", place: "" };
    const data = (await response.json()) as { label?: string; place?: string };
    return { label: data.label ?? "", place: data.place ?? "" };
  } catch {
    return { label: "", place: "" };
  }
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  return (await reverseGeocodePlace(lat, lng)).label;
}

export async function searchPlace(query: string): Promise<PlaceHit[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];
  try {
    const response = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
    if (!response.ok) return [];
    const data = (await response.json()) as { hits?: PlaceHit[] };
    return data.hits ?? [];
  } catch {
    return [];
  }
}

/** Distance in kilometres between two points (haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const radius = 6371;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}
