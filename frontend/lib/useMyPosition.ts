"use client";

/**
 * The one place the browser's position lives.
 *
 * The map used to read the position in three separate places, so a new fix
 * moved the blue dot while the count, the pins and the radius kept describing
 * the place the person had been standing in a minute earlier. Everything now
 * reads this hook, and a new fix replaces the old one in one step.
 *
 * A fix that fails does not throw away the last good one: while the browser is
 * working out where it is, the screen keeps showing the previous place instead
 * of emptying itself.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { geoErrorMessage, getPosition } from "./geo";
import { newerFix, type Fix } from "./latest";

export type PositionStatus = "idle" | "locating" | "ready" | "error";

export function useMyPosition() {
  const [fix, setFix] = useState<Fix | null>(null);
  const [status, setStatus] = useState<PositionStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const newest = useRef<Fix | null>(null);

  const apply = useCallback((incoming: Fix) => {
    const next = newerFix(newest.current, incoming);
    //: An older fix delivered late is dropped, so the map never jumps back to
    //: where the person was.
    if (next === newest.current) return;
    newest.current = next;
    setFix(next);
    setStatus("ready");
    setError(null);
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("error");
      setError(geoErrorMessage({ code: 1 }));
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (position) =>
        apply({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy || 0,
          at: position.timestamp || Date.now(),
        }),
      (failure) => {
        setError(geoErrorMessage(failure));
        setStatus((current) => (current === "ready" ? current : "error"));
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [apply]);

  /**
   * One explicit ask, made because a person pressed the button.
   *
   * It returns the fix it got, so the caller can move the map to that exact
   * point instead of waiting for a state change that may never come: a cached
   * watch fix with a newer timestamp used to swallow the answer, and the button
   * then did nothing at all.
   */
  const request = useCallback(async (): Promise<Fix | null> => {
    setStatus("locating");
    setError(null);
    try {
      const position = await getPosition();
      const fix: Fix = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy || 0,
        at: position.timestamp || Date.now(),
      };
      //: An explicit ask wins over anything the watch already had, even if the
      //: browser hands back a cached reading.
      newest.current = fix;
      setFix(fix);
      setStatus("ready");
      setError(null);
      return fix;
    } catch (failure) {
      setError(geoErrorMessage(failure));
      setStatus("error");
      return null;
    }
  }, []);

  return { fix, status, error, request };
}
