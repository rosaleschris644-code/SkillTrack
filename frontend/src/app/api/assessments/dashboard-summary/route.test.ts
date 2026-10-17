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
  it("requests the opt-in contract and preserves its bounded metadata with no-store", async () => {
    const data = { ...validSummary, performance_trend: [], skill_performance: [], recent_activity: [], results_sampled: 0,
      activity_events: [
        { event_type: "PARENT_REPORT_APPROVED", source_id: 9, assessment_id: 7, assessment_title: "Reading", occurred_at: "2026-10-15T00:00:00Z", submission_status: null },
        { event_type: "PARENT_REPORT_REJECTED", source_id: 8, assessment_id: 7, assessment_title: "Reading", occurred_at: "2026-10-14T00:00:00Z", submission_status: null },
        { event_type: "SUBMISSION_RECEIVED", source_id: 7, assessment_id: 7, assessment_title: "Reading", occurred_at: "2026-10-13T00:00:00Z", submission_status: "SCORED" },
      ] };
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.json()).resolves.toEqual(data);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/assessments/dashboard-summary/?include_activity_events=1", {
      method: "GET", body: undefined, accessToken: "teacher-access",
    });
  });

  it.each(["UNKNOWN", null, {}])("fails closed without leaking malformed event metadata: %s", async (event_type) => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data: {
      ...validSummary, performance_trend: [], skill_performance: [], recent_activity: [], results_sampled: 0,
      activity_events: [{ event_type, source_id: 1, assessment_id: 7, assessment_title: "PRIVATE DETAILS",
        occurred_at: "2026-10-15T00:00:00Z", submission_status: null }],
    } });
    const response = await GET();
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ detail: "SkillTrack returned an invalid response." });
  });

  it.each([401, 403, 503])("preserves safe HTTP %s failure handling for opt-in requests", async (status) => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: false, status, data: { detail: "PRIVATE UPSTREAM DIAGNOSTIC" } });
    const response = await GET();
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).not.toContain("PRIVATE UPSTREAM DIAGNOSTIC");
  });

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
      "/api/assessments/dashboard-summary/?include_activity_events=1",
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
