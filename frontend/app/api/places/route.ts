import { NextResponse } from "next/server";

/**
 * The places people actually name: a pharmacy, a cafe, a restaurant, a
 * supermarket, a mosque. OpenStreetMap has them, and Overpass serves them
 * without a key, which is why the map stops looking empty at city zoom.
 *
 * Cached for a day per box, and limited to a small number, because Overpass is
 * a shared free service and a map that hammers it gets everyone blocked.
 */
export const revalidate = 86400;

const OVERPASS = "https://overpass-api.de/api/interpreter";
const KINDS = "restaurant|cafe|fast_food|pharmacy|fuel|bank|atm|supermarket|hospital|clinic|school|mosque";

type Place = { name: string; lat: number; lng: number; kind: string };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const bbox = url.searchParams.get("bbox");
  if (!bbox || bbox.split(",").length !== 4) {
    return NextResponse.json({ places: [] });
  }
  const query = `[out:json][timeout:20];
(
  node["amenity"~"^(${KINDS})$"](${bbox});
  node["shop"](${bbox});
);
out body 80;`;

  try {
    const response = await fetch(OVERPASS, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "3lmashy-stage1/0.1 (map; contact: owner@3lmashy.local)",
      },
      body: new URLSearchParams({ data: query }).toString(),
      next: { revalidate: 86400 },
    });
    if (!response.ok) return NextResponse.json({ places: [] });
    const data = (await response.json()) as {
      elements?: Array<{ lat: number; lon: number; tags?: Record<string, string> }>;
    };
    const places: Place[] = [];
    for (const element of data.elements ?? []) {
      //: A place with no name is not a place a person can ask for, so it is not
      //: drawn: an unnamed dot on a map is noise.
      const name = element.tags?.name ?? element.tags?.["name:ar"] ?? "";
      if (!name) continue;
      const kind = element.tags?.amenity ?? element.tags?.shop ?? "place";
      places.push({ name, lat: element.lat, lng: element.lon, kind });
      if (places.length >= 60) break;
    }
    return NextResponse.json({ places });
  } catch {
    return NextResponse.json({ places: [] });
  }
}
