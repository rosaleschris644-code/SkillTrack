import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readAuthCookies: vi.fn(), requestDjango: vi.fn(),
  clearAuthCookies: vi.fn((response: Response) => response),
  replaceRefreshedCookies: vi.fn((response: Response) => response),
}));
vi.mock("@/lib/auth/backend", () => ({
  requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
}));
vi.mock("@/lib/auth/cookies", () => ({
  readAuthCookies: () => mocks.readAuthCookies(),
  clearAuthCookies: mocks.clearAuthCookies,
  replaceRefreshedCookies: mocks.replaceRefreshedCookies,
}));

import * as route from "@/app/api/parent/dashboard-summary/route";

const get = () => route.GET(new Request("https://skilltrack.test/api/parent/dashboard-summary"));

const empty = { verified_learners_total: 0, pending_requests_total: 0, approved_reports_total: 0,
  verified_learners: [], pending_requests: [], recent_approved_reports: [] };
const learner = { id: 2, username: "learner", first_name: "Sam", last_name: "Student" };
const valid = { ...empty, verified_learners_total: 7, pending_requests_total: 12, approved_reports_total: 20,
  verified_learners: [learner],
  pending_requests: [{ request_id: 11, learner, assessment_title: "Math", created_at: "2026-10-12T08:00:00Z" }],
  recent_approved_reports: [{ request_id: 10, learner, assessment_title: "Reading", reviewed_at: "2026-10-12T09:00:00Z" }],
};

beforeEach(() => {
  mocks.readAuthCookies.mockReset().mockResolvedValue({ access: "test-access", refresh: undefined });
  mocks.requestDjango.mockReset();
  mocks.clearAuthCookies.mockClear();
  mocks.replaceRefreshedCookies.mockClear();
});

describe("Parent dashboard summary BFF", () => {
  it("exports only GET, leaving unsupported mutation methods to Next.js 405 handling", () => {
    expect(Object.keys(route)).toEqual(["GET"]);
  });

  it.each([empty, valid])("forwards the exact authenticated path and strictly parsed metadata with no-store", async (data) => {
    mocks.requestDjango.mockResolvedValue({ ok: true, status: 200, data });
    const response = await get();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(data);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/parent/dashboard-summary/", {
      method: "GET", body: undefined, accessToken: "test-access",
    });
  });

  it("forwards a selected learner, rejecting mismatched upstream data", async () => {
    const data = { student_id: 2, results: [], skill_progress: [], recommendation: null,
      pending_requests_total: 0, approved_reports_total: 0, pending_requests: [], recent_approved_reports: [] };
    const request = new Request("https://skilltrack.test/api/parent/dashboard-summary?student_id=2");
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data });
    const response = await route.GET(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    await expect(response.json()).resolves.toEqual(data);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/parent/dashboard-summary/?student_id=2", {
      method: "GET", body: undefined, accessToken: "test-access",
    });
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data: { ...data, student_id: 3 } });
    expect((await route.GET(request)).status).toBe(502);
  });

  it("rejects anonymous access without contacting Django", async () => {
    mocks.readAuthCookies.mockResolvedValue({ access: undefined, refresh: undefined });
    const response = await get();
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ detail: "Authentication required." });
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it.each([
    [401, 401, "Authentication required."], [403, 403, "Forbidden."],
    [503, 503, "SkillTrack is temporarily unavailable. Please try again."],
    [500, 503, "SkillTrack is temporarily unavailable. Please try again."],
  ])("sanitizes backend %s without altering established errors", async (status, expected, detail) => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status, data: { detail: "PRIVATE provider details", password: "PRIVATE" } });
    const response = await get();
    expect(response.status).toBe(expected);
    await expect(response.json()).resolves.toEqual({ detail });
  });

  it("returns the established safe unavailable response on transport failure", async () => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status: 0, failure: "network", data: null });
    const response = await get();
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ detail: "SkillTrack is temporarily unavailable. Please try again." });
  });

  it.each([null, {}, { ...valid, pending_requests_total: -1 },
    { ...valid, recent_approved_reports: Array(6).fill(valid.recent_approved_reports[0]) },
    { ...valid, pending_requests: [{ ...valid.pending_requests[0], created_at: "invalid" }] },
    { ...valid, verified_learners: [{ ...learner, email: "PRIVATE" }] },
    { ...valid, recent_approved_reports: [{ ...valid.recent_approved_reports[0], percentage: 80 }] },
    { ...valid, report: "PRIVATE" },
  ])("rejects malformed upstream success without disclosing partial metadata", async (data) => {
    mocks.requestDjango.mockResolvedValue({ ok: true, status: 200, data });
    const response = await get();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ detail: "SkillTrack returned an invalid response." });
  });

  it("preserves one refresh retry and forwards only the summary endpoint", async () => {
    mocks.readAuthCookies.mockResolvedValue({ access: "expired", refresh: "test-refresh" });
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 401, data: {} })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { access: "renewed", refresh: "renewed-refresh" } })
      .mockResolvedValueOnce({ ok: true, status: 200, data: valid });
    const response = await get();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(valid);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(2, "/api/auth/refresh/", { method: "POST", body: { refresh: "test-refresh" } });
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(3, "/api/parent/dashboard-summary/", { method: "GET", body: undefined, accessToken: "renewed" });
    expect(mocks.replaceRefreshedCookies).toHaveBeenCalledTimes(1);
  });
});
