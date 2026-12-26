"use client";

import { arabicMessage } from "./errors";

export class RequestFailed extends Error {
  code: string;
  details?: Record<string, unknown>;
  status: number;

  constructor(status: number, error: { code?: string; details?: Record<string, unknown> | null }) {
    super(arabicMessage(error.code, error.details));
    this.status = status;
    this.code = error.code ?? "request_failed";
    this.details = error.details ?? undefined;
  }
}

let csrfToken: string | null = null;

async function csrf(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch("/api/v1/auth/csrf/", { credentials: "include" });
  const data = (await response.json()) as { csrfToken: string };
  csrfToken = data.csrfToken;
  return csrfToken;
}

async function send(method: string, path: string, body?: unknown): Promise<unknown> {
  const token = await csrf();
  const response = await fetch(path, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-CSRFToken": token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; details?: Record<string, unknown> | null } } | null)?.error ?? { code: "request_failed" };
    throw new RequestFailed(response.status, error);
  }
  return payload;
}

export const api = {
  post: (path: string, body?: unknown) => send("POST", path, body),
  patch: (path: string, body?: unknown) => send("PATCH", path, body),
  get: async (path: string) => {
    const response = await fetch(path, { credentials: "include", cache: "no-store" });
    const payload = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const error = (payload as { error?: { code?: string; details?: Record<string, unknown> | null } } | null)?.error ?? { code: "request_failed" };
      throw new RequestFailed(response.status, error);
    }
    return payload;
  },
};
