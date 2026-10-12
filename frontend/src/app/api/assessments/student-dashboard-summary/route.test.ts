import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readAuthCookies: vi.fn(),
  requestDjango: vi.fn(),
  clearAuthCookies: vi.fn((response: Response) => response),
  replaceRefreshedCookies: vi.fn((response: Response) => response),
}));

vi.mock("@/lib/auth/backend", () => ({
  requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
}));
vi.mock("@/lib/auth/cookies", () => ({
  readAuthCookies: () => mocks.readAuthCookies(),
  clearAuthCookies: (response: Response) => mocks.clearAuthCookies(response),
  replaceRefreshedCookies: mocks.replaceRefreshedCookies,
}));

import * as route from "@/app/api/assessments/student-dashboard-summary/route";
import {
  emptyStudentDashboardSummary,
  validStudentDashboardSummary,
} from "@/lib/assessments/student-dashboard-summary.test-fixtures";

beforeEach(() => {
  mocks.readAuthCookies.mockReset().mockResolvedValue({ access: "student-access", refresh: undefined });
  mocks.requestDjango.mockReset();
  mocks.clearAuthCookies.mockClear();
  mocks.replaceRefreshedCookies.mockClear();
});

describe("Student dashboard summary BFF route", () => {
  it("exports GET only", () => {
    expect(Object.keys(route)).toEqual(["GET"]);
  });

  it.each([validStudentDashboardSummary(), emptyStudentDashboardSummary()])(
    "forwards the exact endpoint and returns strictly parsed no-store data", async (data) => {
      mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data });
      const response = await route.GET();
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual(data);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith(
        "/api/assessments/student-dashboard-summary/",
        { method: "GET", body: undefined, accessToken: "student-access" },
      );
    },
  );

  it("rejects anonymous access before contacting Django", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({ access: undefined, refresh: undefined });
    const response = await route.GET();
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ detail: "Authentication required." });
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it.each([
    [401, 401, "Authentication required."],
    [403, 403, "Forbidden."],
    [503, 503, "SkillTrack is temporarily unavailable. Please try again."],
    [500, 503, "SkillTrack is temporarily unavailable. Please try again."],
  ])("safely handles backend HTTP %s", async (status, expectedStatus, detail) => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false, status, data: { detail: "PRIVATE upstream information", token: "PRIVATE token" },
    });
    const response = await route.GET();
    expect(response.status).toBe(expectedStatus);
    await expect(response.json()).resolves.toEqual({ detail });
  });

  it.each([
    { ...validStudentDashboardSummary(), answer_key: "PRIVATE" },
    { ...validStudentDashboardSummary(), results_sampled: 21 },
    { ...validStudentDashboardSummary(), recent_results: [{ secret: "PRIVATE" }] },
    null,
  ])("fails closed on malformed upstream success", async (data) => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data });
    const response = await route.GET();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ detail: "SkillTrack returned an invalid response." });
  });

  it("preserves the established one-refresh retry and exact forwarding path", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({ access: "expired-access", refresh: "refresh-token" });
    const data = validStudentDashboardSummary();
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 401, data: {} })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { access: "renewed-access", refresh: "renewed-refresh" } })
      .mockResolvedValueOnce({ ok: true, status: 200, data });
    const response = await route.GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(data);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(2, "/api/auth/refresh/", {
      method: "POST", body: { refresh: "refresh-token" },
    });
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(3, "/api/assessments/student-dashboard-summary/", {
      method: "GET", body: undefined, accessToken: "renewed-access",
    });
    expect(mocks.replaceRefreshedCookies).toHaveBeenCalledTimes(1);
  });
});
