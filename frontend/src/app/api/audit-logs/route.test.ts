import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ cookies: vi.fn(), django: vi.fn(), replace: vi.fn((r: Response) => r) }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.cookies, replaceRefreshedCookies: mocks.replace, clearAuthCookies: (r: Response) => r }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.django }));
import * as route from "./route";
const request = (query = "") => new Request(`https://skilltrack.test/api/audit-logs${query}`);
beforeEach(() => { vi.clearAllMocks(); mocks.cookies.mockResolvedValue({ access: "synthetic" }); mocks.django.mockReset(); });
describe("Audit BFF", () => {
  it("forwards only validated queries using authenticated GET and no-store", async () => {
    mocks.django.mockResolvedValue({ ok: true, status: 200, data: { results: [], next_cursor: null } });
    const response = await route.GET(request("?target_type=USER&actor_id=4&page_size=50"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.django).toHaveBeenCalledWith("/api/audit-logs/?target_type=USER&actor_id=4&page_size=50", expect.objectContaining({ method: "GET", accessToken: "synthetic" }));
    expect(Object.keys(route)).toEqual(["GET"]);
  });
  it.each(["?actor_id=1&actor_id=2", "?cursor=", "?secret=x"])("rejects invalid query without upstream call %s", async (query) => {
    expect((await route.GET(request(query))).status).toBe(400); expect(mocks.django).not.toHaveBeenCalled();
  });
  it("requires a session and refreshes through existing HttpOnly handling", async () => {
    mocks.cookies.mockResolvedValueOnce({}); expect((await route.GET(request())).status).toBe(401);
    expect(mocks.django).not.toHaveBeenCalled();
    mocks.cookies.mockResolvedValue({ access: "expired", refresh: "synthetic-refresh" });
    mocks.django.mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: true, status: 200, data: { access: "new-access" } })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { results: [], next_cursor: null } });
    const response = await route.GET(request()); expect(response.status).toBe(200);
    expect(mocks.replace).toHaveBeenCalled(); expect(JSON.stringify(await response.json())).not.toContain("access");
  });
  it.each([400, 403, 503])("sanitizes upstream HTTP %s", async (status) => {
    mocks.django.mockResolvedValue({ ok: false, status, data: { detail: "PRIVATE STORAGE" } });
    const response = await route.GET(request()); expect(response.status).toBe(status);
    expect(JSON.stringify(await response.json())).not.toContain("PRIVATE");
  });
  it("rejects unknown fields in successful responses", async () => {
    mocks.django.mockResolvedValue({ ok: true, status: 200, data: { results: [], next_cursor: null, private: "secret" } });
    expect((await route.GET(request())).status).toBe(502);
  });
});
