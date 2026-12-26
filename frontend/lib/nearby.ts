/**
 * The radius the map actually uses.
 *
 * The old rule was a fixed 5 km, which lied in both directions: it said "0
 * nearby" in a city where the nearest task was 6 km away, and it hid tasks the
 * person could see on the screen. The rule here is: start from what is
 * available, then let the person widen it.
 */
import { distanceKm, type LatLng } from "./geo";

/** Rungs a person can step through, in kilometres. */
export const RADIUS_LADDER_KM = [5, 10, 25, 50, 100] as const;

export type GeoTask = {
  pickup_lat?: string | number | null;
  pickup_lng?: string | number | null;
};

/** A task can only be drawn or counted when its pickup point is a real point. */
export function hasPoint(task: GeoTask): boolean {
  if (task.pickup_lat == null || task.pickup_lng == null) return false;
  if (String(task.pickup_lat).trim() === "" || String(task.pickup_lng).trim() === "") return false;
  const lat = Number(task.pickup_lat);
  const lng = Number(task.pickup_lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return true;
}

export function pointOf(task: GeoTask): LatLng {
  return { lat: Number(task.pickup_lat), lng: Number(task.pickup_lng) };
}

/** The tasks inside the radius of the position in use. No position, no answer. */
export function withinRadius<T extends GeoTask>(tasks: T[], centre: LatLng | null, km: number): T[] {
  if (!centre) return [];
  return tasks.filter((task) => hasPoint(task) && distanceKm(centre, pointOf(task)) <= km);
}

/** The distance to the nearest task, or null when there is none to measure. */
export function nearestKm<T extends GeoTask>(tasks: T[], centre: LatLng | null): number | null {
  if (!centre) return null;
  let best: number | null = null;
  for (const task of tasks) {
    if (!hasPoint(task)) continue;
    const km = distanceKm(centre, pointOf(task));
    if (best === null || km < best) best = km;
  }
  return best;
}

/**
 * The radius to start from: the smallest rung that reaches the nearest task, so
 * the first thing the person sees is never an empty circle when there is
 * something a few kilometres away. Never shrinks below `floorKm`, so a radius
 * the person widened by hand is not taken back from them.
 */
export function radiusFor<T extends GeoTask>(
  tasks: T[],
  centre: LatLng | null,
  floorKm = RADIUS_LADDER_KM[0],
): number {
  const nearest = nearestKm(tasks, centre);
  if (nearest === null) return floorKm;
  const rung = RADIUS_LADDER_KM.find((km) => km >= nearest) ?? RADIUS_LADDER_KM[RADIUS_LADDER_KM.length - 1];
  return Math.max(floorKm, rung);
}

/** The next rung up, or the same one when there is nothing wider left. */
export function nextRadius(km: number): number {
  return RADIUS_LADDER_KM.find((rung) => rung > km) ?? RADIUS_LADDER_KM[RADIUS_LADDER_KM.length - 1];
}
