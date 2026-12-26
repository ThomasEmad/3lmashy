"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { Alert, Button, Card } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { geoErrorMessage } from "@/lib/geo";
import type { Role, Task } from "@/lib/types";

const ACTIVE = ["GOING_TO_PICKUP", "PICKED_UP", "IN_TRANSIT"];
const PING_EVERY_MS = 25_000;
const POLL_EVERY_MS = 20_000;

type Ping = {
  lat: string;
  lng: string;
  accuracy_m: number | null;
  recorded_at: string;
  user_id: number;
  user_name: string | null;
};

function ago(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "دلوقتي";
  const minutes = Math.round(seconds / 60);
  return `قبل ${minutes} دقيقة`;
}

export function LiveTracking({ task, role, userId }: { task: Task; role: Role; userId: number }) {
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ping, setPing] = useState<Ping | null>(null);
  const watchRef = useRef<number | null>(null);
  const lastSent = useRef(0);
  const mapRef = useRef<HTMLDivElement | null>(null);

  const active = ACTIVE.includes(task.status);
  const accepted = task.offers?.find((offer) => offer.id === task.accepted_offer);
  const isExecutor = accepted?.executor === userId;

  // The person waiting watches; the person moving shares.
  useEffect(() => {
    if (!active || isExecutor) return;
    let cancelled = false;
    async function poll() {
      try {
        const data = (await api.get(`/api/v1/tasks/${task.id}/location/`)) as {
          active: boolean;
          ping: Ping | null;
        };
        if (!cancelled) setPing(data.ping);
      } catch {
        if (!cancelled) setPing(null);
      }
    }
    poll();
    const timer = setInterval(poll, POLL_EVERY_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, isExecutor, task.id]);

  // Draw the last known position once there is one.
  useEffect(() => {
    if (!ping || !mapRef.current) return;
    let map: import("leaflet").Map | null = null;
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !mapRef.current) return;
      map = L.map(mapRef.current, { zoomControl: false, attributionControl: false }).setView(
        [Number(ping.lat), Number(ping.lng)],
        15,
      );
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);
      L.circleMarker([Number(ping.lat), Number(ping.lng)], {
        radius: 9,
        color: "#0E6B5B",
        fillColor: "#0E6B5B",
        fillOpacity: 0.9,
      }).addTo(map);
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [ping]);

  useEffect(() => () => {
    if (watchRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(watchRef.current);
    }
  }, []);

  if (!active || role === "STAFF") return null;

  function stopSharing() {
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    setSharing(false);
  }

  function startSharing() {
    setError(null);
    setNotice(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setNotice("المتصفح ده مش بيدعم تحديد المكان، فمش هينفع تشارك مكانك منه.");
      return;
    }
    watchRef.current = navigator.geolocation.watchPosition(
      async (position) => {
        setSharing(true);
        setNotice(null);
        const now = Date.now();
        if (now - lastSent.current < PING_EVERY_MS) return;
        lastSent.current = now;
        try {
          await api.post(`/api/v1/tasks/${task.id}/location/`, {
            lat: position.coords.latitude.toFixed(6),
            lng: position.coords.longitude.toFixed(6),
            accuracy_m: Math.round(position.coords.accuracy ?? 0),
          });
        } catch (caught) {
          setError(caught instanceof RequestFailed ? caught.message : "مقدرناش نبعت مكانك دلوقتي.");
        }
      },
      (failure) => {
        stopSharing();
        // Here the only way forward is the browser's own permission; there is
        // no map search on this card to fall back to.
        setNotice(
          (failure as GeolocationPositionError).code === 1
            ? "مش مسموح لنا نعرف مكانك، فمش بنقدر نشاركه. لو عايز، اسمح بالموقع من إعدادات المتصفح وجرّب تاني."
            : geoErrorMessage(failure),
        );
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
  }

  return (
    <Card>
      <h2 className="font-display text-base font-bold">مكان المنفّذ</h2>
      <p className="mt-1 text-[11px] leading-5 text-muted">
        المكان بيتبعت بس وانت في المشوار، وبيتشاف منه الطرف التاني في المشوار ده لوحده. أول ما المشوار
        يخلص، بيتوقف.
      </p>

      {notice ? (
        <div className="mt-3">
          <Alert>{notice}</Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      {isExecutor ? (
        <div className="mt-3">
          {sharing ? (
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-brand-700">بنتابع معاك…</span>
              <Button variant="secondary" onClick={stopSharing}>
                وقّف المشاركة
              </Button>
            </div>
          ) : (
            <Button onClick={startSharing}>شارك مكاني</Button>
          )}
        </div>
      ) : (
        <div className="mt-3">
          {ping ? (
            <>
              <p className="text-xs text-ink-soft">
                {ping.user_name ?? "المنفّذ"} آخر مرة اتشاف {ago(ping.recorded_at)}
                {ping.accuracy_m ? ` · دقة حوالي ${ping.accuracy_m} متر` : ""}
              </p>
              <div ref={mapRef} className="mt-3 h-48 w-full overflow-hidden rounded-xl border border-line" />
            </>
          ) : (
            <p className="rounded-xl bg-sand p-3 text-xs leading-6 text-ink-soft">
              المنفّذ لسه مفيش مكان وصلك منه. لما يدوس «شارك مكاني» هيظهر هنا على طول.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
