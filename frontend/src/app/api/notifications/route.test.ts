import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ cookies: vi.fn(), django: vi.fn(), replace: vi.fn((response: Response) => response) }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.cookies, replaceRefreshedCookies: mocks.replace,
  clearAuthCookies: (response: Response) => response }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.django }));
vi.mock("@/lib/auth/config", () => ({ getAppOrigin: () => "https://skilltrack.test" }));
import * as listRoute from "./route";
import * as readRoute from "./[id]/read/route";
const context = (id = "1") => ({ params: Promise.resolve({ id }) });
const request = (body: unknown = {}, origin = "https://skilltrack.test") => new Request("https://skilltrack.test/api/notifications/1/read", {
  method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body),
});
const row = { id: 1, kind: "STUDENT_ASSIGNED", occurred_at: "2026-10-17T01:00:00Z", title: "Assigned",
  detail: "Assessment assigned.", href: "/workspace/assigned", read_at: "2026-10-17T02:00:00Z" };
beforeEach(() => { vi.clearAllMocks(); mocks.django.mockReset(); mocks.cookies.mockResolvedValue({ access: "synthetic-access" }); });
describe("Notification BFF", () => {
  it("forwards raw duplicate/invalid queries without dropping them and returns no-store", async () => {
    mocks.django.mockResolvedValue({ ok: true, status: 200, data: { results: [], next_cursor: null } });
    const response = await listRoute.GET(new Request("https://skilltrack.test/api/notifications?page_size=1&page_size=2&extra=x"));
    expect(mocks.django).toHaveBeenCalledWith("/api/notifications/?page_size=1&page_size=2&extra=x", expect.objectContaining({ method: "GET", accessToken: "synthetic-access" }));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("requires authentication before forwarding", async () => {
    mocks.cookies.mockResolvedValue({});
    expect((await listRoute.GET(new Request("https://skilltrack.test/api/notifications"))).status).toBe(401);
    expect(mocks.django).not.toHaveBeenCalled();
  });
  it("reuses authenticated refresh and rotated HttpOnly cookies", async () => {
    mocks.cookies.mockResolvedValue({ access: "expired", refresh: "synthetic-refresh" });
    mocks.django.mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { access: "new-access" } })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { results: [], next_cursor: null } });
    expect((await listRoute.GET(new Request("https://skilltrack.test/api/notifications"))).status).toBe(200);
    expect(mocks.replace).toHaveBeenCalled();
    expect(mocks.django.mock.calls[1][0]).toBe("/api/auth/refresh/");
  });
  it.each([400, 401, 403, 404, 503])("preserves HTTP %s safely", async (status) => {
    mocks.django.mockResolvedValue({ ok: false, status, data: { detail: "Request unavailable." } });
    const response = await listRoute.GET(new Request("https://skilltrack.test/api/notifications"));
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("rejects malformed successful upstream data and network failure", async () => {
    mocks.django.mockResolvedValueOnce({ ok: true, status: 200, data: { results: [], secret: "PRIVATE" } })
      .mockResolvedValueOnce({ ok: false, status: 503, failure: "network" });
    const response = await listRoute.GET(new Request("https://skilltrack.test/api/notifications"));
    expect(response.status).toBe(502); expect(await response.text()).not.toContain("PRIVATE");
    expect((await listRoute.GET(new Request("https://skilltrack.test/api/notifications"))).status).toBe(503);
  });
  it("validates mutation origin, empty body, and dynamic IDs before forwarding", async () => {
    expect((await readRoute.POST(request({}, "https://evil.test"), context())).status).toBe(403);
    expect((await readRoute.POST(request({ read_at: "fake" }), context())).status).toBe(400);
    expect((await readRoute.POST(request(), context("0"))).status).toBe(404);
    expect((await readRoute.POST(request(), context("999999999999999999"))).status).toBe(404);
    expect(mocks.django).not.toHaveBeenCalled();
  });
  it("accepts only the matching server-confirmed read response", async () => {
    mocks.django.mockResolvedValueOnce({ ok: true, status: 200, data: row })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...row, id: 2 } });
    const response = await readRoute.POST(request(), context());
    expect(response.status).toBe(200);
    expect(mocks.django).toHaveBeenCalledWith("/api/notifications/1/read/", expect.objectContaining({ method: "POST", body: {} }));
    expect((await readRoute.POST(request(), context())).status).toBe(502);
  });
  it("exports only the supported methods", () => {
    expect(Object.keys(listRoute)).toEqual(["GET"]);
    expect(Object.keys(readRoute)).toEqual(["POST"]);
  });
});
