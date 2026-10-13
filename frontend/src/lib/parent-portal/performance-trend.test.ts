import { afterEach, describe, expect, it, vi } from "vitest";
import { loadParentPerformanceTrend } from "@/lib/parent-portal/client";
import { parseParentPerformanceTrend } from "@/lib/parent-portal/types";

const point = {
  request_id: 1, assessment_title: "Fractions", submitted_at: "2026-10-13T00:00:00.123456Z",
  earned_points: 8, total_points: 10, percentage: 80,
};
afterEach(() => vi.unstubAllGlobals());

describe("Parent performance trend parser", () => {
  it.each([0, 1, 2, 6])("accepts %i valid points", (count) => {
    const data = { results: Array.from({ length: count }, (_, index) => ({ ...point, request_id: index + 1 })) };
    expect(parseParentPerformanceTrend(data)).toEqual(data);
  });
  it.each(Object.keys(point))("rejects a missing %s", (key) => {
    const value: Record<string, unknown> = { ...point };
    delete value[key];
    expect(parseParentPerformanceTrend({ results: [value] })).toBeNull();
  });
  it.each([
    null, [], {}, { results: [], learner: {} },
    { results: Array(7).fill(point) }, { results: [point, point] },
  ])("rejects malformed root, excess entries and duplicates", (value) => {
    expect(parseParentPerformanceTrend(value)).toBeNull();
  });
  it.each([
    { request_id: 0 }, { request_id: "1" }, { request_id: Number.MAX_SAFE_INTEGER + 1 },
    { request_id: 1.5 }, { assessment_title: " " }, { assessment_title: 1 },
    { submitted_at: "2026-02-30T00:00:00Z" }, { submitted_at: "2026-10-13" },
    { submitted_at: "2026-10-13T25:00:00Z" }, { earned_points: -1 },
    { earned_points: 11 }, { earned_points: Number.MAX_SAFE_INTEGER + 1 },
    { total_points: 0 }, { total_points: Number.MAX_SAFE_INTEGER + 1 },
    { percentage: 101 }, { percentage: Number.NaN }, { percentage: 80.5 },
    { percentage: "80" }, { percentage: 70 }, { private_details: "PRIVATE" },
  ])("rejects invalid nested data without partial results", (overrides) => {
    expect(parseParentPerformanceTrend({ results: [{ ...point, ...overrides }] })).toBeNull();
  });
  it("preserves authoritative round-to-even values and zero/full scores", () => {
    for (const [earned_points, total_points, percentage] of [[1, 8, 12], [3, 8, 38], [0, 1, 0], [1, 1, 100]]) {
      const data = { results: [{ ...point, earned_points, total_points, percentage }] };
      expect(parseParentPerformanceTrend(data)).toEqual(data);
    }
  });
  it("rejects nonchronological results without reordering them", () => {
    expect(parseParentPerformanceTrend({ results: [point, { ...point, request_id: 2, submitted_at: "2026-10-12T00:00:00Z" }] })).toBeNull();
  });
});

describe("Parent performance trend client", () => {
  it("uses the exact same-origin path, no-store, and AbortSignal", async () => {
    const data = { results: [point] };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(data), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    await expect(loadParentPerformanceTrend(7, signal)).resolves.toEqual({ ok: true, status: 200, data });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/parent/performance-trend/7", {
      method: "GET", credentials: "same-origin", cache: "no-store", signal,
    });
  });
  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])("does not request invalid ID %s", async (id) => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(loadParentPerformanceTrend(id)).resolves.toEqual({ ok: false, status: 404, error: null });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([401, 403, 404, 503])("preserves safe HTTP %i", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "PRIVATE" }), { status })));
    await expect(loadParentPerformanceTrend(7)).resolves.toEqual({ ok: false, status, error: null });
  });
  it.each(["not-json", JSON.stringify({ results: [{ ...point, percentage: 110 }] })])("rejects invalid success", async (body) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    await expect(loadParentPerformanceTrend(7)).resolves.toEqual({ ok: false, status: 502, error: null });
  });
  it("propagates aborts without retrying", async () => {
    const fetch = vi.fn((_url: string, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const request = loadParentPerformanceTrend(7, controller.signal);
    controller.abort();
    await expect(request).rejects.toThrow("Aborted");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
