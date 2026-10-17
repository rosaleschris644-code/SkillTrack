import { parseNotificationPage, parseNotificationRead, validNotificationCursor,
  type NotificationItem, type NotificationPage } from "./types";

export type NotificationResult<T> = { ok: true; data: T } | { ok: false; status: number };

async function request<T>(path: string, parser: (value: unknown) => T | null,
  signal?: AbortSignal, method: "GET" | "POST" = "GET"): Promise<NotificationResult<T>> {
  try {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", signal,
      ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: "{}" } : {}) });
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (!response.ok) return { ok: false, status: response.status };
    let value: unknown;
    try { value = await response.json(); }
    catch {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      return { ok: false, status: 502 };
    }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const data = parser(value);
    return data ? { ok: true, data } : { ok: false, status: 502 };
  } catch {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return { ok: false, status: 503 };
  }
}

export function loadNotifications(signal?: AbortSignal, cursor?: string): Promise<NotificationResult<NotificationPage>> {
  if (cursor !== undefined && !validNotificationCursor(cursor)) return Promise.resolve({ ok: false, status: 400 });
  return request(`/api/notifications${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, parseNotificationPage, signal);
}

export function markNotificationRead(id: number, signal?: AbortSignal): Promise<NotificationResult<NotificationItem>> {
  if (!Number.isSafeInteger(id) || id < 1) return Promise.resolve({ ok: false, status: 404 });
  return request(`/api/notifications/${id}/read`, (value) => {
    const item = parseNotificationRead(value);
    return item?.id === id ? item : null;
  }, signal, "POST");
}
