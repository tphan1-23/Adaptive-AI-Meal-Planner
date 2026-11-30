// Small wrapper around fetch for our own /api routes.
// Throws ApiError with the server's { error } message, so pages can show it.

import { isoDay } from "./dates";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The whole error answer, for extras such as suggested alternatives. */
    public data?: Record<string, unknown> | null,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(path, {
    ...rest,
    // The user's own date, so the server's "today" is theirs and not UTC.
    headers: { "X-Local-Date": isoDay(new Date()), ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Signed out (or session expired): go to login and come back here afterwards.
    if (res.status === 401 && typeof window !== "undefined") {
      const here = window.location.pathname + window.location.search;
      window.location.assign(`/login?next=${encodeURIComponent(here)}`);
    }
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data);
  }
  return data as T;
}
