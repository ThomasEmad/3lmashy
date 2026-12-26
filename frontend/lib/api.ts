import { cookies } from "next/headers";
import type { Category, Paginated, Task, User } from "./types";

export const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

type ApiResult<T> = { ok: boolean; status: number; data: T | null };

async function request<T>(path: string, cookie: string): Promise<ApiResult<T>> {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      headers: { cookie, accept: "application/json" },
      cache: "no-store",
    });
    const data = response.status === 204 ? null : ((await response.json()) as T);
    return { ok: response.ok, status: response.status, data: response.ok ? data : null };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export async function apiGet<T>(path: string): Promise<ApiResult<T>> {
  const cookie = (await cookies()).toString();
  return request<T>(path, cookie);
}

export async function getCurrentUser(): Promise<User | null> {
  const result = await apiGet<User>("/api/v1/auth/me/");
  return result.ok ? result.data : null;
}

export async function getCategories(): Promise<Category[]> {
  // The catalogue changes when we change it, not when a person opens the form.
  // Cached for five minutes server-side so every publish page does not pay for
  // the same list, and the browser keeps it too.
  try {
    const response = await fetch(`${API_BASE}/api/v1/categories/`, {
      headers: { accept: "application/json" },
      next: { revalidate: 300 },
    });
    if (!response.ok) return [];
    return (await response.json()) as Category[];
  } catch {
    return [];
  }
}

/** The public marketplace: the live map, read without the viewer's session. */
export async function getPublicTasks(query = ""): Promise<Task[]> {
  try {
    const response = await fetch(`${API_BASE}/api/v1/tasks/${query}`, {
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) return [];
    const data = (await response.json()) as Paginated<Task>;
    return data.results;
  } catch {
    return [];
  }
}

export async function getTasks(query = ""): Promise<Task[]> {
  const result = await apiGet<Paginated<Task>>(`/api/v1/tasks/${query}`);
  return result.ok && result.data ? result.data.results : [];
}

/**
 * The list as a visitor sees it: every open task, with no session attached.
 *
 * The live map draws exactly this list, so a screen that has to agree with the
 * map has to ask the same question the map asks.
 */
export async function getOpenTasks(query = ""): Promise<Task[]> {
  const result = await request<Paginated<Task>>(`/api/v1/tasks/${query}`, "");
  return result.ok && result.data ? result.data.results : [];
}

/** One page of tasks with the count and the next link, for lists that grow. */
export async function getTasksPage(query = ""): Promise<Paginated<Task>> {
  const result = await apiGet<Paginated<Task>>(`/api/v1/tasks/${query}`);
  return result.ok && result.data
    ? result.data
    : { count: 0, next: null, previous: null, results: [] };
}

export async function getTask(id: string | number): Promise<Task | null> {
  const result = await apiGet<Task>(`/api/v1/tasks/${id}/`);
  return result.ok ? result.data : null;
}

export type MyOffer = {
  id: number;
  task_id: number;
  title: string;
  category: string;
  task_status: string;
  amount_piasters: number;
  commission_piasters: number;
  //: What is left of the offer after the site's cut.
  net_piasters?: number;
  commission_rate_bps?: number;
  state: "WAITING" | "CHOSEN" | "DONE" | "DISPUTED" | "CANCELLED" | "NOT_CHOSEN" | "WITHDRAWN";
  created_at: string;
  can_withdraw: boolean;
};

/** عروضي: every offer this executor made, and where each one stands. */
export async function getMyOffers(): Promise<MyOffer[]> {
  const result = await apiGet<{ count: number; rows: MyOffer[] }>("/api/v1/me/offers/");
  return result.ok && result.data ? result.data.rows : [];
}
