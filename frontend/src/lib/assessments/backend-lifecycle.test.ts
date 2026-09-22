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

import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseAssessmentLifecycleApiError,
  parseAssessmentLifecycleResult,
  parseManagedAssessmentList,
} from "@/lib/assessments/types";

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({ access: "access", refresh: undefined });
  mocks.requestDjango.mockReset();
});

describe("assessment close backend contract", () => {
  const request = () =>
    requestAssessmentBackend({
      path: "/api/assessments/9/close/",
      method: "POST",
      parseSuccess: parseAssessmentLifecycleResult,
      passthroughErrorStatuses: new Set([409]),
      parsePassthroughError: parseAssessmentLifecycleApiError,
    });

  it("preserves the exact safe conflict", async () => {
    const conflict = {
      code: "assessment.invalid_transition",
      detail: "This assessment cannot be closed from its current status.",
    };
    mocks.requestDjango.mockResolvedValueOnce({ ok: false, status: 409, data: conflict });
    const response = await request();
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual(conflict);
  });

  it("turns malformed conflicts and success payloads into safe 502 failures", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        data: { code: "assessment.invalid_transition", detail: "database detail" },
      })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { id: 9, status: "PUBLISHED" } });

    for (const expectedCall of [1, 2]) {
      const response = await request();
      expect(response.status, `call ${expectedCall}`).toBe(502);
      await expect(response.json()).resolves.toEqual({
        detail: "SkillTrack returned an invalid response.",
      });
    }
  });
});

describe("managed assessment backend contract", () => {
  it("turns an excluded lifecycle status into a safe 502 failure", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        {
          id: 9,
          title: "Review quiz",
          subject: "Science",
          grade_level: "Grade 8",
          status: "FOR_REVIEW",
          duration_minutes: 20,
          question_count: 2,
          total_points: 10,
          created_at: "2026-09-20T00:00:00Z",
          updated_at: "2026-09-21T00:00:00Z",
        },
      ],
    });

    const response = await requestAssessmentBackend({
      path: "/api/assessments/managed/",
      method: "GET",
      parseSuccess: parseManagedAssessmentList,
    });

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });
});
