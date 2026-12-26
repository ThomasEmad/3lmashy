/**
 * Two small guards for anything that arrives asynchronously and can arrive out
 * of order: a list of tasks, or a position fix.
 *
 * Both bugs they prevent look the same on a phone: the screen goes back to what
 * it showed a moment ago, or to nothing at all, because an older answer landed
 * after a newer one.
 */

/** Numbers each request in the order it was made. */
export class LatestGate {
  private issued = 0;

  /** Call once per request, before sending it. The token identifies that request. */
  begin(): number {
    this.issued += 1;
    return this.issued;
  }

  /**
   * True only when this response belongs to the newest request made. An older
   * response that lands late is refused, so it cannot overwrite a newer one.
   */
  accept(token: number): boolean {
    return token >= this.issued;
  }

  /** The newest token handed out so far. */
  get newest(): number {
    return this.issued;
  }
}

export type Fix = { lat: number; lng: number; accuracy: number; at: number };

/**
 * Keeps the newest fix. A fix taken earlier but delivered later is dropped
 * rather than replacing the position that is actually current.
 */
export function newerFix(previous: Fix | null, incoming: Fix): Fix {
  if (previous && incoming.at < previous.at) return previous;
  return incoming;
}

/** True when two fixes describe a different place, to the metre. */
export function fixMoved(a: Fix | null, b: Fix | null, metres = 25): boolean {
  if (!a || !b) return a !== b;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  const distance = 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  return distance >= metres;
}
