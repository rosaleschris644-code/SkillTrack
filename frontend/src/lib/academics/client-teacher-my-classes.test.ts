import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadTeacherClassRoster, loadTeacherMyClasses } from "@/lib/academics/client";
import { classesPage, rosterPage } from "./teacher-my-classes.test-fixtures";

const mockFetch = vi.fn();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
beforeEach(() => { vi.stubGlobal("fetch", mockFetch); });
afterEach(() => { mockFetch.mockReset(); vi.unstubAllGlobals(); });

describe("Teacher class paginated clients", () => {
  for (const [name, path, fixture, load] of [
    ["classes", "/api/academics/my-classes", classesPage, loadTeacherMyClasses],
    ["roster", "/api/academics/my-classes/18/roster", rosterPage,
      (pagination = {}, signal?: AbortSignal) => loadTeacherClassRoster(18, pagination, signal)],
  ] as const) {
    describe(name, () => {
      it("uses same-origin GET/no-store with defaults and AbortSignal", async () => {
        mockFetch.mockResolvedValueOnce(json(fixture));
        const signal = new AbortController().signal;
        expect(await load({}, signal)).toEqual({ ok: true, status: 200, data: fixture });
        expect(mockFetch).toHaveBeenCalledExactlyOnceWith(path,
          { method: "GET", credentials: "same-origin", cache: "no-store", signal });
      });
      it("forwards explicit page and maximum page size without changing defaults", async () => {
        const page = { ...fixture, page: 2, page_size: 50, results: [] };
        mockFetch.mockResolvedValueOnce(json(page));
        expect(await load({ page: 2, page_size: 50 })).toEqual({ ok: true, status: 200, data: page });
        expect(mockFetch.mock.calls[0][0]).toBe(`${path}?page=2&page_size=50`);
      });
      it.each([400, 401, 403, 404, 502, 503])("preserves HTTP %s without forwarding error bodies", async (status) => {
        mockFetch.mockResolvedValueOnce(json({ detail: "PRIVATE backend details" }, status));
        expect(await load()).toEqual({ ok: false, status });
      });
      it("fails closed on malformed JSON and malformed successful shapes", async () => {
        mockFetch.mockResolvedValueOnce(new Response("not JSON", { status: 200 }));
        expect(await load()).toEqual({ ok: false, status: 502 });
        mockFetch.mockResolvedValueOnce(json({ ...fixture, secret: "PRIVATE" }));
        expect(await load()).toEqual({ ok: false, status: 502 });
      });
      it("returns a safe network failure and preserves cancellation", async () => {
        mockFetch.mockRejectedValueOnce(new Error("PRIVATE transport error"));
        expect(await load()).toEqual({ ok: false, status: 503 });
        const abort = new DOMException("Aborted", "AbortError");
        mockFetch.mockRejectedValueOnce(abort);
        await expect(load()).rejects.toBe(abort);
      });
      it("preserves cancellation while reading response JSON", async () => {
        const abort = new DOMException("Aborted", "AbortError");
        mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: vi.fn().mockRejectedValue(abort) });
        await expect(load()).rejects.toBe(abort);
      });
      it("passes an aborted signal through without turning cancellation into an unavailable outcome", async () => {
        const controller = new AbortController();
        controller.abort();
        mockFetch.mockImplementationOnce((_path, options) => Promise.reject(options.signal.reason));
        await expect(load({}, controller.signal)).rejects.toBe(controller.signal.reason);
      });
      it.each([
        { page: 0 }, { page: -1 }, { page: 1.5 }, { page: Number.MAX_SAFE_INTEGER + 1 },
        { page_size: 0 }, { page_size: 51 }, { page_size: Number.MAX_SAFE_INTEGER + 1 },
      ])("rejects invalid client pagination %j without fetching", async (pagination) => {
        expect(await load(pagination)).toEqual({ ok: false, status: 400 });
        expect(mockFetch).not.toHaveBeenCalled();
      });
    });
  }
  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects invalid class ID %s without fetching", async (id) => {
    expect(await loadTeacherClassRoster(id)).toEqual({ ok: false, status: 404 });
    expect(mockFetch).not.toHaveBeenCalled();
  });
  it("fails closed if a successful roster belongs to a different class", async () => {
    mockFetch.mockResolvedValueOnce(json({ ...rosterPage, teaching_class: { ...rosterPage.teaching_class, id: 19 } }));
    expect(await loadTeacherClassRoster(18)).toEqual({ ok: false, status: 502 });
  });
});
