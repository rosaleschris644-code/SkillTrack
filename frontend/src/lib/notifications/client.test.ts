import { afterEach, describe, expect, it, vi } from "vitest";
import { loadNotifications, markNotificationRead } from "./client";

const row = { id: 2, kind: "STUDENT_ASSIGNED", occurred_at: "2026-10-17T01:00:00Z", title: "Assigned",
  detail: "Assessment assigned.", href: "/workspace/assigned", read_at: "2026-10-17T02:00:00Z" };
afterEach(() => vi.restoreAllMocks());
describe("Notification client", () => {
  it("loads same-origin uncached pages with cancellation and cursor support", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ results: [], next_cursor: null })));
    const signal = new AbortController().signal;
    await expect(loadNotifications(signal, "signed:cursor")).resolves.toEqual({ ok: true, data: { results: [], next_cursor: null } });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/notifications?cursor=signed%3Acursor", { method: "GET", signal, credentials: "same-origin", cache: "no-store" });
  });
  it.each([400, 401, 403, 404, 502, 503])("preserves safe HTTP %s outcomes", async (status) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("PRIVATE", { status }));
    await expect(loadNotifications()).resolves.toEqual({ ok: false, status });
  });
  it.each(["invalid JSON", JSON.stringify({ results: [row], next_cursor: null, secret: true })])("rejects malformed responses", async (body) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body));
    await expect(loadNotifications()).resolves.toEqual({ ok: false, status: 502 });
  });
  it("handles network failure without disclosing transport details", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("PRIVATE"));
    await expect(loadNotifications()).resolves.toEqual({ ok: false, status: 503 });
  });
  it("propagates cancellation and never fetches invalid IDs/cursors", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const controller = new AbortController(); controller.abort();
    await expect(loadNotifications(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(loadNotifications(undefined, "?")).resolves.toEqual({ ok: false, status: 400 });
    await expect(markNotificationRead(0)).resolves.toEqual({ ok: false, status: 404 });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("propagates cancellation while consuming the response body", async () => {
    const controller = new AbortController();
    const response = new Response("{}");
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort(); throw new DOMException("Aborted", "AbortError");
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
    await expect(loadNotifications(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
  it("sends only an empty read body and accepts a matching confirmed receipt", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(row)));
    await expect(markNotificationRead(2)).resolves.toEqual({ ok: true, data: row });
    expect(fetch).toHaveBeenCalledWith("/api/notifications/2/read", expect.objectContaining({ method: "POST", body: "{}", cache: "no-store", credentials: "same-origin" }));
  });
  it("rejects mismatched or unconfirmed read receipts", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ ...row, id: 3 })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...row, read_at: null })));
    await expect(markNotificationRead(2)).resolves.toEqual({ ok: false, status: 502 });
    await expect(markNotificationRead(2)).resolves.toEqual({ ok: false, status: 502 });
  });
});
