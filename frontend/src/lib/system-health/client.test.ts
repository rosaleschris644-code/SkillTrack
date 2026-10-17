import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSystemHealth } from "./client";
import { validHealth } from "./test-fixtures";

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("System Health client", () => {
  it("uses a same-origin uncached GET and validates the result", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(validHealth())));
    await expect(loadSystemHealth()).resolves.toEqual({ ok: true, data: validHealth() });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith("/api/system/health", expect.objectContaining({
      method: "GET", cache: "no-store", credentials: "same-origin", signal: expect.any(AbortSignal),
    }));
  });
  it.each([401, 403, 404, 502, 503])("preserves failure status %s", async (status) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("private diagnostics", { status }));
    await expect(loadSystemHealth()).resolves.toEqual({ ok: false, status });
  });
  it.each(["not JSON", JSON.stringify({ ...validHealth(), password: "private" })])("fails closed on malformed responses", async (body) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body));
    await expect(loadSystemHealth()).resolves.toEqual({ ok: false, status: 502 });
  });
  it("maps network failures safely", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("private transport error"));
    await expect(loadSystemHealth()).resolves.toEqual({ ok: false, status: 503 });
  });
  it("propagates cancellation without another request", async () => {
    const parent = new AbortController();
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    }));
    const request = loadSystemHealth(parent.signal);
    const assertion = expect(request).rejects.toMatchObject({ name: "AbortError" });
    parent.abort();
    await assertion;
  });
  it("bounds the page request without changing shared fetch behavior", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    }));
    const request = loadSystemHealth();
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(request).resolves.toEqual({ ok: false, status: 503 });
    expect(vi.getTimerCount()).toBe(0);
  });
});
