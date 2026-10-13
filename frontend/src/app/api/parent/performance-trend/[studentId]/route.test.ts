import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readAuthCookies: vi.fn(), requestDjango: vi.fn(),
  clearAuthCookies: vi.fn((response: Response) => response),
  replaceRefreshedCookies: vi.fn((response: Response) => response),
}));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: (...args: unknown[]) => mocks.requestDjango(...args) }));
vi.mock("@/lib/auth/cookies", () => ({
  readAuthCookies: () => mocks.readAuthCookies(),
  clearAuthCookies: mocks.clearAuthCookies, replaceRefreshedCookies: mocks.replaceRefreshedCookies,
}));
import * as route from "@/app/api/parent/performance-trend/[studentId]/route";

const data = { results: [{ request_id: 1, assessment_title: "Math", submitted_at: "2026-10-13T00:00:00Z", earned_points: 8, total_points: 10, percentage: 80 }] };
const get = (studentId = "7") => route.GET(new Request(`http://localhost/api/parent/performance-trend/${studentId}`), { params: Promise.resolve({ studentId }) });
beforeEach(() => {
  mocks.readAuthCookies.mockReset().mockResolvedValue({ access: "test-access", refresh: undefined });
  mocks.requestDjango.mockReset(); mocks.clearAuthCookies.mockClear(); mocks.replaceRefreshedCookies.mockClear();
});

describe("Parent performance trend BFF", () => {
  it("exports GET only", () => expect(Object.keys(route)).toEqual(["GET"]));
  it.each([{ results: [] }, data])("forwards the authenticated path with strict no-store output", async (value) => {
    mocks.requestDjango.mockResolvedValue({ ok: true, status: 200, data: value });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    await expect(response.json()).resolves.toEqual(value);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/parent/performance-trend/7/", { method: "GET", body: undefined, accessToken: "test-access" });
  });
  it.each(["0", "-1", "1.5", "abc", "01", "9007199254740992"])("rejects invalid ID %s before forwarding", async (id) => {
    expect((await get(id)).status).toBe(404);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("requires authentication", async () => {
    mocks.readAuthCookies.mockResolvedValue({ access: undefined, refresh: undefined });
    expect((await get()).status).toBe(401);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it.each([[401, 401], [403, 403], [404, 404], [503, 503], [500, 503]])("safely handles backend %i", async (status, expected) => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status, data: { detail: "PRIVATE internal data" } });
    const response = await get();
    expect(response.status).toBe(expected);
    expect(JSON.stringify(await response.json())).not.toContain("PRIVATE");
  });
  it.each([null, {}, { results: [{ ...data.results[0], percentage: 110 }] }, { ...data, scores: "PRIVATE" }])("fails closed for malformed upstream success", async (value) => {
    mocks.requestDjango.mockResolvedValue({ ok: true, status: 200, data: value });
    const response = await get();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ detail: "SkillTrack returned an invalid response." });
  });
  it("uses the existing one-refresh retry", async () => {
    mocks.readAuthCookies.mockResolvedValue({ access: "expired", refresh: "test-refresh" });
    mocks.requestDjango.mockResolvedValueOnce({ ok: false, status: 401, data: {} })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { access: "renewed" } })
      .mockResolvedValueOnce({ ok: true, status: 200, data });
    expect((await get()).status).toBe(200);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(3, "/api/parent/performance-trend/7/", { method: "GET", body: undefined, accessToken: "renewed" });
  });
});
