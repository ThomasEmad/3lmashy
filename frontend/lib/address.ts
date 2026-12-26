/**
 * An address a person reads, not a database row.
 *
 * OpenStreetMap hands back a display_name that is assembled for machines:
 * "mosque,شارع محمد توفيق خشبه, سادس,أسيوط, مصر,71516" — commas in the wrong
 * places for Arabic, an English word in the middle, a postal code at the end.
 * This builds the label from the address components instead, street to city,
 * with the Arabic comma, and keeps the postal code out of what people read.
 */

export type AddressRow = {
  display_name?: string;
  name?: string;
  address?: Record<string, string | undefined>;
};

const STREET = ["road", "pedestrian", "footway", "path", "residential", "neighbourhood"];
const AREA = ["suburb", "quarter", "neighbourhood", "city_district", "district"];
const CITY = ["city", "town", "village", "municipality", "state_district"];
const REGION = ["state", "region", "province"];

/** A postal code and the country are data, not something to read out loud. */
const NOT_A_LABEL = /^\d{4,6}$|^(مصر|Egypt|EG)$/i;

function firstOf(address: Record<string, string | undefined> | undefined, keys: string[]): string {
  if (!address) return "";
  for (const key of keys) {
    const value = address[key]?.trim();
    if (value) return value;
  }
  return "";
}

export function formatAddress(row: AddressRow): string {
  //: A house number belongs in front of the street: an executor at the door
  //: needs "4 شارع سليمان جوهر", not just the street.
  const number = row.address?.house_number?.trim() ?? "";
  const road = firstOf(row.address, STREET);
  const street = [number, road].filter(Boolean).join(" ");
  const area = firstOf(row.address, AREA);
  const city = firstOf(row.address, CITY);
  const region = firstOf(row.address, REGION);

  const parts: string[] = [];
  for (const part of [street, area, city, region]) {
    if (!part || parts.includes(part)) continue;
    parts.push(part);
  }
  if (parts.length >= 2) {
    //: Street, then the district, then the city the person would name. The
    //: middle rungs are dropped before either end is.
    const label = parts.length > 3 ? [parts[0], parts[1], parts[parts.length - 1]] : parts;
    return label.join("، ");
  }

  //: Nothing usable in the components: keep the pieces of display_name that
  //: read like a place, still without the postal code or the country.
  const fallback = (row.display_name ?? "")
    .split(",")
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 0 && !NOT_A_LABEL.test(piece));
  //: A leading number is a house number, not a place: it belongs in front of
  //: the street, the way it is said out loud.
  if (fallback.length >= 2 && /^\d{1,5}$/.test(fallback[0])) {
    return [`${fallback[0]} ${fallback[1]}`, ...fallback.slice(2, 3)].join("، ");
  }
  return fallback.slice(0, 3).join("، ");
}

/** The place's own name when it has one (a mosque, a cafe, a shop). */
export function placeName(row: AddressRow): string {
  const name = row.name?.trim();
  if (name && !NOT_A_LABEL.test(name)) return name;
  return "";
}

/**
 * The two lines a place deserves.
 *
 * A tapped place has a name and an address, and they answer different
 * questions: "صيدلية العزبي" is which door, "شارع الجمهورية، أسيوط" is where to
 * walk. When the map gave the place no name, the address is the whole answer
 * and there is no second line.
 */
export function placeLine(
  name: string | null | undefined,
  address: string | null | undefined,
): { title: string; sub: string } {
  const named = (name ?? "").trim();
  const where = displayAddress(address);
  if (named) return { title: named, sub: where };
  return { title: where || "موقع على الخريطة", sub: "" };
}

/**
 * A stored address, cleaned for display.
 *
 * Records keep whatever the geocoder handed us at the time, and the rule is
 * that stored records are never rewritten. So the cleanup happens on the way
 * out: the same parts, the Arabic comma, no postal code, no country.
 */
export function displayAddress(stored: string | null | undefined): string {
  const text = (stored ?? "").trim();
  if (!text) return "";
  if (!text.includes(",")) return text;
  return formatAddress({ display_name: text });
}
