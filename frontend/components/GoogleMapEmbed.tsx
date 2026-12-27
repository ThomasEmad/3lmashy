"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Google's map, without a key.
 *
 * The Maps JavaScript API wants a key and a billing account; this project has
 * neither. The plain embed at maps.google.com wants nothing, and draws the same
 * map with the same pin and the same Arabic labels. What it cannot do is take a
 * tap to set a point or follow a moving dot, so our own map keeps the picker
 * and the live tracking, and this draws a place that has already been chosen.
 *
 * The coordinates sit in the frame's URL in plain text, which is why it is only
 * ever rendered where the exact address is already allowed to be seen.
 */
export function GoogleMapEmbed({
  lat,
  lng,
  label,
  zoom = 16,
  height = 200,
}: {
  lat: number;
  lng: number;
  label?: string;
  zoom?: number;
  height?: number;
}) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const frame = useRef<HTMLIFrameElement | null>(null);

  const point = `${lat},${lng}`;
  const src = `https://maps.google.com/maps?q=${point}&z=${zoom}&hl=ar&output=embed`;
  const open = `https://maps.google.com/?q=${point}`;

  useEffect(() => {
    setState("loading");
    //: A frame that never arrives must not leave an empty rectangle behind it.
    const timer = setTimeout(() => {
      setState((current) => (current === "ready" ? current : "failed"));
    }, 8000);
    return () => clearTimeout(timer);
  }, [src]);

  return (
    <div className="overflow-hidden rounded-xl border border-line/70">
      {state === "failed" ? (
        <div className="flex flex-col items-start gap-2 bg-sand p-4">
          <p className="text-sm font-semibold">{label ?? "مكان الاستلام"}</p>
          <p className="text-xs leading-5 text-ink-soft">
            الخريطة مش عايزة تفتح دلوقتي. المكان محفوظ عندنا زي ما هو، وتقدر تشوفه على خرائط جوجل.
          </p>
          <a className="btn btn-ghost" href={open} target="_blank" rel="noreferrer">
            افتح في خرائط جوجل
          </a>
        </div>
      ) : (
        <div className="relative" style={{ height }}>
          {state === "loading" ? (
            <div className="absolute inset-0 grid place-items-center bg-sand text-xs text-muted">
              بنجيب الخريطة…
            </div>
          ) : null}
          <iframe
            ref={frame}
            src={src}
            title={label ? `خريطة ${label}` : "خريطة المكان"}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            onLoad={() => setState("ready")}
            style={{ border: 0, width: "100%", height: "100%", display: "block" }}
          />
        </div>
      )}
      {state !== "failed" ? (
        <a
          className="block bg-sand px-4 py-2 text-xs text-accent underline-offset-4 hover:underline"
          href={open}
          target="_blank"
          rel="noreferrer"
        >
          افتح في خرائط جوجل
        </a>
      ) : null}
    </div>
  );
}
