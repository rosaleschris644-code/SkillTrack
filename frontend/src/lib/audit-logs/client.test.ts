import { afterEach, describe, expect, it, vi } from "vitest";
import { loadAuditLogs } from "./client";
afterEach(() => vi.restoreAllMocks());
describe("Audit client", () => {
  it("uses same-origin no-store GET with unchanged filters and cancellation", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ results: [], next_cursor: null })));
    const signal = new AbortController().signal;
    expect((await loadAuditLogs(new URLSearchParams("action=USER_ACTIVATED&cursor=signed%3Acursor"), signal)).ok).toBe(true);
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/audit-logs?action=USER_ACTIVATED&cursor=signed%3Acursor", { method: "GET", credentials: "same-origin", cache: "no-store", signal });
  });
  it.each([400, 401, 403, 404, 503])("returns HTTP %s without leaking its body", async (status) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("PRIVATE", { status }));
    expect(await loadAuditLogs(new URLSearchParams())).toEqual({ ok: false, status });
  });
  it("rejects invalid queries before fetching", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    expect(await loadAuditLogs(new URLSearchParams("actor_id=1&actor_id=2"))).toEqual({ ok: false, status: 400 });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects invalid JSON and malformed success contracts", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("private"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [], token: "private" })));
    for (let i = 0; i < 2; i++) expect(await loadAuditLogs(new URLSearchParams())).toEqual({ ok: false, status: 502 });
  });
  it("isolates network failures and does not turn cancellation into success", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("private network detail"));
    expect(await loadAuditLogs(new URLSearchParams())).toEqual({ ok: false, status: 503 });
    const controller = new AbortController(); controller.abort();
    await expect(loadAuditLogs(new URLSearchParams(), controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});
