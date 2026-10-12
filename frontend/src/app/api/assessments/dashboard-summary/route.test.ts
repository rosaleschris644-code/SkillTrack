import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readAuthCookies: vi.fn(),
  requestDjango: vi.fn(),
}));

vi.mock("@/lib/auth/backend", () => ({
  requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
}));
vi.mock("@/lib/auth/cookies", () => ({
  clearAuthCookies: (response: Response) => response,
  readAuthCookies: () => mocks.readAuthCookies(),
  replaceRefreshedCookies: (response: Response) => response,
}));

import { GET } from "@/app/api/assessments/dashboard-summary/route";

const validSummary = {
  assessments_total: 2,
  assessments_draft: 1,
  assessments_published: 1,
  assignments_total: 3,
  submissions_total: 2,
  recommendations_pending: 1,
  responses_needing_review: 1,
  parent_requests_pending: 1,
  grading_attention: [
    {
      assessment_id: 8,
      assessment_title: "Reading response",
      assessment_status: "CLOSED",
      responses_needing_review: 1,
    },
  ],
  active_assessments: [
    {
      assessment_id: 7,
      title: "Algebra check",
      subject: "Mathematics",
      grade_level: "Grade 8",
      assigned_students: 3,
      submitted_students: 2,
      responses_needing_review: 0,
    },
  ],
};

const validLegacySummary = {
  assessments_total: 2,
  assessments_draft: 1,
  assessments_published: 1,
  assignments_total: 3,
  submissions_total: 2,
  recommendations_pending: 1,
};

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({
    access: "teacher-access",
    refresh: undefined,
  });
  mocks.requestDjango.mockReset();
});

describe("teacher dashboard summary BFF route", () => {
  it("preserves all fourteen fields from a future analytics backend", async () => {
    const analytics = {
      ...validSummary, performance_trend: [], skill_performance: [],
      recent_activity: [], results_sampled: 0,
    };
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data: analytics });
    const response = await GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(analytics);
  });

  it("fails closed on a partial analytics contract", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true, status: 200, data: { ...validSummary, performance_trend: [] },
    });
    const response = await GET();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ detail: "SkillTrack returned an invalid response." });
  });

  it("preserves the exact legacy summary during a frontend-first rollout", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: validLegacySummary,
    });

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(validLegacySummary);
  });

  it("forwards and returns the strictly parsed complete summary", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: validSummary,
    });

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(validSummary);
    expect(mocks.requestDjango).toHaveBeenCalledWith(
      "/api/assessments/dashboard-summary/",
      {
        method: "GET",
        body: undefined,
        accessToken: "teacher-access",
      },
    );
  });

  it("turns a malformed upstream success payload into a safe 502", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...validSummary, unexpected: "not allowed" },
    });

    const response = await GET();

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });
});
