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
  parseStudentResultPassthroughError,
  parseSubmissionResult,
} from "@/lib/assessments/types";

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({
    access: "server-access",
    refresh: undefined,
  });
  mocks.requestDjango.mockReset();
});

describe("student result BFF error boundary", () => {
  const request = () =>
    requestAssessmentBackend({
      path: "/api/assessments/assigned/4/result/",
      method: "GET",
      parseSuccess: parseSubmissionResult,
      passthroughErrorStatuses: new Set([404, 409]),
      parsePassthroughError: parseStudentResultPassthroughError,
    });

  it("preserves the exact owned not-submitted 404", async () => {
    const notSubmitted = {
      code: "submission.not_found",
      detail: "This assessment has not been submitted yet.",
    };
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 404,
      data: notSubmitted,
    });

    const response = await request();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual(notSubmitted);
  });

  it.each([
    ["generic", { detail: "Not found." }],
    [
      "missing or wrong-owner style",
      {
        code: "assignment.not_found",
        detail: "Private assignment ownership detail.",
      },
    ],
  ])("turns an unrecognized %s backend 404 into a safe generic 404", async (_label, data) => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 404,
      data,
    });

    const response = await request();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ detail: "Not found." });
  });

  it("preserves only the exact withheld-result 409", async () => {
    const withheld = {
      code: "result.not_released",
      detail: "Your result has been submitted and is awaiting teacher release.",
    };
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 409,
      data: withheld,
    });

    const response = await request();

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual(withheld);
  });

  it.each([
    { code: "result.not_released", detail: "Private backend detail." },
    { code: "unrelated.conflict", detail: "Private conflict detail." },
    { detail: "Malformed conflict." },
  ])("turns an unrecognized backend 409 into a safe 502", async (data) => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 409,
      data,
    });

    const response = await request();

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });
});
