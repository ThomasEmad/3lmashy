import { NextResponse } from "next/server";

import { formatAddress, type AddressRow } from "@/lib/address";

/**
 * Address lookup for the map. Nominatim (OpenStreetMap) is free and needs no
 * key; its usage policy asks for a real User-Agent, light traffic and caching,
 * so every call goes through here with a one-day cache.
 */

const UA = "3lmashy-stage1/0.1 (map prototype; contact: owner@3lmashy.local)";
const BASE = "https://nominatim.openstreetmap.org";

export const revalidate = 86400;

type Hit = { label: string; lat: number; lng: number };

type Row = AddressRow & { lat: string; lon: string };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q");
  const lat = url.searchParams.get("lat");
  const lng = url.searchParams.get("lng");

  try {
    if (q && q.trim().length >= 3) {
      const target = `${BASE}/search?format=jsonv2&addressdetails=1&accept-language=ar&countrycodes=eg&limit=6&q=${encodeURIComponent(q)}`;
      const response = await fetch(target, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        next: { revalidate: 86400 },
      });
      const data = (await response.json()) as Row[];
      const hits: Hit[] = data.map((row) => ({
        label: formatAddress(row),
        lat: Number(row.lat),
        lng: Number(row.lon),
      }));
      return NextResponse.json({ hits });
    }

    if (lat && lng) {
      const target = `${BASE}/reverse?format=jsonv2&addressdetails=1&accept-language=ar&zoom=18&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
      const response = await fetch(target, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        next: { revalidate: 86400 },
      });
      const data = (await response.json()) as Row;
      return NextResponse.json({ label: formatAddress(data), place: data.name ?? "" });
    }

    return NextResponse.json({ error: "missing_query" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "lookup_failed" }, { status: 502 });
  }
}
