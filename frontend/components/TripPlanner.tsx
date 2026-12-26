"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Button, Card, EmptyState, Field, Input } from "@/components/ui";
import { LocationPicker } from "@/components/LocationPicker";
import { RequestFailed, api } from "@/lib/client";
import { dateTime, money } from "@/lib/format";
import type { TripRow } from "@/app/trips/page";

type Pin = { lat: number; lng: number; address: string };
type Match = {
  task_id: number;
  title: string;
  pickup_address: string;
  destination_address: string;
  order_value_piasters: number;
  pickup_distance_km: number;
  dropoff_distance_km: number;
  score: number;
};

export function TripPlanner({ trips }: { trips: TripRow[] }) {
  const router = useRouter();
  const [origin, setOrigin] = useState<Pin | null>(null);
  const [destination, setDestination] = useState<Pin | null>(null);
  const [departure, setDeparture] = useState("");
  const [capacity, setCapacity] = useState("");
  const [transport, setTransport] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [matches, setMatches] = useState<Record<number, Match[]>>({});
  const [loadingMatches, setLoadingMatches] = useState<number | null>(null);

  async function addTrip(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!origin || !destination) {
      setError("حدد نقطة الانطلاق والوصول من الخريطة الأول.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/v1/trips/", {
        origin_address: origin.address,
        origin_lat: origin.lat,
        origin_lng: origin.lng,
        destination_address: destination.address,
        destination_lat: destination.lat,
        destination_lng: destination.lng,
        departure_at: new Date(departure).toISOString(),
        capacity_kg: capacity || null,
        transport_mode: transport,
      });
      setOrigin(null);
      setDestination(null);
      setDeparture("");
      setCapacity("");
      setTransport("");
      setOpen(false);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "تعذّر تسجيل الرحلة.");
    } finally {
      setBusy(false);
    }
  }

  async function showMatches(tripId: number) {
    setLoadingMatches(tripId);
    try {
      const data = (await api.get(`/api/v1/trips/${tripId}/matches/`)) as { matches: Match[] };
      setMatches((current) => ({ ...current, [tripId]: data.matches ?? [] }));
    } catch {
      setMatches((current) => ({ ...current, [tripId]: [] }));
    } finally {
      setLoadingMatches(null);
    }
  }

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}

      {open ? (
        <Card>
          <h2 className="font-display text-base font-bold">رحلة جديدة</h2>
          <form onSubmit={addTrip} className="mt-3 space-y-3">
            <LocationPicker label="بتنطلق منين؟" value={origin} onChange={setOrigin} />
            <LocationPicker label="رايح فين؟" value={destination} onChange={setDestination} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="هتسافر امتى؟" htmlFor="departure">
                <Input
                  id="departure"
                  type="datetime-local"
                  required
                  value={departure}
                  onChange={(event) => setDeparture(event.target.value)}
                />
              </Field>
              <Field label="تقدر تشيل كام كيلو؟ (اختياري)" htmlFor="capacity">
                <Input
                  id="capacity"
                  inputMode="decimal"
                  value={capacity}
                  onChange={(event) => setCapacity(event.target.value)}
                  placeholder="5"
                />
              </Field>
            </div>
            <Field label="هتروح بإيه؟ (اختياري)" htmlFor="transport">
              <Input
                id="transport"
                value={transport}
                onChange={(event) => setTransport(event.target.value)}
                placeholder="مترو، موتوسيكل، عربية…"
              />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? "بنسجّل…" : "سجّل الرحلة"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                إلغاء
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Button onClick={() => setOpen(true)}>ضيف رحلة</Button>
      )}

      {trips.length === 0 ? (
        <EmptyState
          title="مفيش رحلات مسجلة"
          body="سجّل رحلة واحدة، وهنوريك المشاوير اللي على سكتك بدل ما تدور على كل مشوار لوحده."
        />
      ) : (
        <ul className="space-y-3">
          {trips.map((trip) => (
            <li key={trip.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">
                      {trip.origin_address} ← {trip.destination_address}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {dateTime(trip.departure_at)}
                      {trip.transport_mode ? ` · ${trip.transport_mode}` : ""}
                      {trip.capacity_kg ? ` · بتشيل ${Number(trip.capacity_kg)} كيلو` : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-sand px-2.5 py-1 text-[11px] text-ink-soft">
                    {trip.status === "PLANNED" ? "مخططة" : trip.status === "CANCELLED" ? "اتلغت" : trip.status_label}
                  </span>
                </div>

                {trip.status === "PLANNED" ? (
                  <Button
                    className="mt-3"
                    variant="secondary"
                    onClick={() => showMatches(trip.id)}
                    disabled={loadingMatches === trip.id}
                  >
                    {loadingMatches === trip.id ? "بندوّر…" : "شوف المشاوير اللي على طريقك"}
                  </Button>
                ) : null}

                {matches[trip.id] ? (
                  matches[trip.id].length === 0 ? (
                    <p className="mt-3 rounded-xl bg-sand p-3 text-xs leading-6 text-ink-soft">
                      مفيش مشوار مفتوح على الطريق ده دلوقتي. لو حد نشر حاجة على سكتك هتلاقيها هنا.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {matches[trip.id].map((row) => (
                        <li key={row.task_id} className="rounded-xl border border-line p-3">
                          <Link href={`/tasks/${row.task_id}`} className="text-sm font-bold hover:underline">
                            {row.title}
                          </Link>
                          <p className="mt-1 text-[11px] text-muted">
                            {row.pickup_address} ← {row.destination_address}
                          </p>
                          <p className="mt-1 text-xs text-ink-soft">
                            <span className="num font-bold text-brand-700">{money(row.order_value_piasters)}</span>
                            {" · "}
                            بعيد عن بدايتك {row.pickup_distance_km} كم، وعن وصولك {row.dropoff_distance_km} كم
                          </p>
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
