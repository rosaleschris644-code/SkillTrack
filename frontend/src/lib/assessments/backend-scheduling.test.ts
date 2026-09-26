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
  parseAssignmentSchedulingApiError,
  parseStudentAssessmentDetail,
  parseStudentSubmitPassthroughError,
  parseSubmissionResult,
} from "@/lib/assessments/types";

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({
    access: "server-access",
    refresh: undefined,
  });
  mocks.requestDjango.mockReset();
});

describe("scheduling error BFF boundary", () => {
  const detailRequest = () =>
    requestAssessmentBackend({
      path: "/api/assessments/assigned/4/",
      method: "GET",
      parseSuccess: parseStudentAssessmentDetail,
      passthroughErrorStatuses: new Set([403]),
      parsePassthroughError: parseAssignmentSchedulingApiError,
    });

  it.each([
    ["assignment.not_open", "This assessment is not available yet."],
    [
      "assignment.deadline_passed",
      "The deadline for this assessment has passed.",
    ],
  ])("preserves exact safe scheduling code %s", async (code, detail) => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 403,
      data: { code, detail },
    });

    const response = await detailRequest();

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ code, detail });
  });

  it("turns unrelated or malformed upstream 403 bodies into generic Forbidden", async () => {
    for (const data of [
      { code: "permission.denied", detail: "private policy" },
      {
        code: "assignment.not_open",
        detail: "This assessment is not available yet.",
        internal: "private",
      },
      { token: "private" },
    ]) {
      mocks.requestDjango.mockResolvedValueOnce({
        ok: false,
        status: 403,
        data,
      });
      const response = await detailRequest();
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ detail: "Forbidden." });
    }
  });

  it("preserves safe 401, 404, 409 and upstream failure behavior", async () => {
    const duplicate = {
      code: "submission.already_submitted",
      detail: "This assessment has already been submitted.",
    };
    const submitRequest = () =>
      requestAssessmentBackend({
        path: "/api/assessments/assigned/4/submit/",
        method: "POST",
        body: { answers: [] },
        parseSuccess: parseSubmissionResult,
        passthroughErrorStatuses: new Set([403, 409]),
        parsePassthroughError: parseStudentSubmitPassthroughError,
      });

    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 401, data: {} })
      .mockResolvedValueOnce({ ok: false, status: 404, data: {} })
      .mockResolvedValueOnce({ ok: false, status: 409, data: duplicate })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        data: { detail: "private" },
      });

    expect((await submitRequest()).status).toBe(401);
    expect((await submitRequest()).status).toBe(404);
    const conflict = await submitRequest();
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toEqual(duplicate);
    const unavailable = await submitRequest();
    expect(unavailable.status).toBe(503);
    await expect(unavailable.json()).resolves.toEqual({
      detail: "SkillTrack is temporarily unavailable. Please try again.",
    });
  });
});
