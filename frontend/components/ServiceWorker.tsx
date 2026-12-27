"use client";

import { useEffect } from "react";

/**
 * Registers the offline shell.
 *
 * A worker is what turns the site into something a phone will install and open
 * without a browser chrome, and what answers with the offline page instead of a
 * dead tab when the signal drops.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register);
    return () => window.removeEventListener("load", register);
  }, []);
  return null;
}
