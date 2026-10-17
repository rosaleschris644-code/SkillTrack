import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ cookies: vi.fn(), django: vi.fn(), replace: vi.fn((response: Response) => response) }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.cookies,
  replaceRefreshedCookies: mocks.replace, clearAuthCookies: (response: Response) => response }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.django }));
import * as route from "./route";
import { validHealth } from "@/lib/system-health/test-fixtures";

beforeEach(() => { vi.clearAllMocks(); mocks.django.mockReset(); mocks.cookies.mockResolvedValue({ access: "synthetic-access" }); });
describe("System Health authenticated BFF", () => {
  it("forwards the fixed endpoint and validated metadata with no-store", async () => {
    mocks.django.mockResolvedValue({ ok: true, status: 200, data: validHealth() });
    const response = await route.GET();
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual(validHealth());
    expect(mocks.django).toHaveBeenCalledExactlyOnceWith("/api/system/health/", { method: "GET", body: undefined, accessToken: "synthetic-access" });
  });
  it("rejects missing authentication before upstream access", async () => {
    mocks.cookies.mockResolvedValue({});
    expect((await route.GET()).status).toBe(401);
    expect(mocks.django).not.toHaveBeenCalled();
  });
  it("reuses existing refresh and cookie rotation", async () => {
    mocks.cookies.mockResolvedValue({ access: "expired", refresh: "synthetic-refresh" });
    mocks.django.mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: true, status: 200, data: { access: "new-access", refresh: "new-refresh" } })
      .mockResolvedValueOnce({ ok: true, status: 200, data: validHealth() });
    expect((await route.GET()).status).toBe(200);
    expect(mocks.django.mock.calls.map((args) => args[0])).toEqual(["/api/system/health/", "/api/auth/refresh/", "/api/system/health/"]);
    expect(mocks.replace).toHaveBeenCalledWith(expect.any(Response), "new-access", "new-refresh");
  });
  it.each([[401, 401], [403, 403], [404, 404], [502, 503], [503, 503]])("sanitizes upstream HTTP %s", async (upstream, expected) => {
    mocks.django.mockResolvedValue({ ok: false, status: upstream, data: { detail: "PRIVATE DATABASE PASSWORD" } });
    const response = await route.GET();
    expect(response.status).toBe(expected);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).not.toContain("PRIVATE");
  });
  it("rejects malformed success without leaking diagnostic details", async () => {
    mocks.django.mockResolvedValue({ ok: true, status: 200, data: { ...validHealth(), secret: "PRIVATE" } });
    const response = await route.GET();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ detail: "SkillTrack returned an invalid response." });
  });
  it("maps network failure safely and exports no mutation handlers", async () => {
    mocks.django.mockResolvedValue({ ok: false, status: 503, failure: "network" });
    expect((await route.GET()).status).toBe(503);
    expect(Object.keys(route)).toEqual(["GET"]);
  });
});
