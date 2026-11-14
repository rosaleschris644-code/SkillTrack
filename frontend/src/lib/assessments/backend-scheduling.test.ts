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
import { POST as assignStudent } from "@/app/api/assessments/[assessmentId]/assignments/route";
import {
  parseAssignmentSchedulingApiError,
  parseStudentAssessmentStartApiError,
  parseStudentAssessmentTiming,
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
  it.each([true, false])("preserves individual schedule fields through the real BFF route: %s", async (scheduled) => {
    const schedule = { available_from: "2026-11-15T01:00:00.000Z", due_at: "2026-11-16T01:00:00.000Z" };
    const body = { student_id: 31, ...(scheduled ? schedule : {}) };
    const assignment = { id: 60, student_id: 31, student_username: "synthetic", student_first_name: "", student_last_name: "",
      available_from: scheduled ? schedule.available_from : null, due_at: scheduled ? schedule.due_at : null,
      assigned_at: "2026-11-14T01:00:00Z", is_submitted: false, has_submission_history: false,
      current_attempt_number: 1, current_attempt_status: "READY", can_grant_retake: false };
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 201, data: assignment });
    const response = await assignStudent(new Request("http://localhost:3000/api/assessments/225/assignments", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), { params: Promise.resolve({ assessmentId: "225" }) });
    expect(mocks.requestDjango).toHaveBeenCalledWith("/api/assessments/225/assignments/", {
      method: "POST", body, accessToken: "server-access",
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(assignment);
  });
  const timing = {
    status: "ACTIVE",
    availability_code: null,
    available_from: null,
    due_at: "2026-10-01T09:00:00Z",
    started_at: "2026-10-01T08:00:00Z",
    expires_at: "2026-10-01T08:20:00Z",
    effective_cutoff: "2026-10-01T08:20:00Z",
    server_now: "2026-10-01T08:00:00Z",
  };

  it("accepts only strict timer Start success and known error contracts", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: true, status: 200, data: timing })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        data: {
          code: "assignment.not_timed",
          detail: "This assessment does not require a timed start.",
        },
      });
    const start = () => requestAssessmentBackend({
      path: "/api/assessments/assigned/4/start/",
      method: "POST",
      body: {},
      parseSuccess: parseStudentAssessmentTiming,
      passthroughErrorStatuses: new Set([400, 403, 409]),
      parsePassthroughError: parseStudentAssessmentStartApiError,
    });

    const success = await start();
    expect(success.status).toBe(200);
    await expect(success.json()).resolves.toEqual(timing);
    const knownError = await start();
    expect(knownError.status).toBe(400);
    await expect(knownError.json()).resolves.toEqual({
      code: "assignment.not_timed",
      detail: "This assessment does not require a timed start.",
    });
  });

  it("accepts a valid untimed snapshot with an assignment deadline", async () => {
    const untimedWithDeadline = {
      status: "UNTIMED",
      availability_code: null,
      available_from: null,
      due_at: "2026-10-01T09:00:00Z",
      started_at: null,
      expires_at: null,
      effective_cutoff: "2026-10-01T09:00:00Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: untimedWithDeadline,
    });

    const response = await requestAssessmentBackend({
      path: "/api/assessments/assigned/4/timing/",
      method: "GET",
      parseSuccess: parseStudentAssessmentTiming,
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(untimedWithDeadline);
  });

  it("collapses malformed timer success and domain errors to safe failures", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: true, status: 200, data: { status: "ACTIVE" } })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        data: { code: "assignment.not_timed", detail: "private" },
      });
    const start = () => requestAssessmentBackend({
      path: "/api/assessments/assigned/4/start/",
      method: "POST",
      body: {},
      parseSuccess: parseStudentAssessmentTiming,
      passthroughErrorStatuses: new Set([400, 403, 409]),
      parsePassthroughError: parseStudentAssessmentStartApiError,
    });

    for (const response of [await start(), await start()]) {
      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({
        detail: "SkillTrack returned an invalid response.",
      });
    }
  });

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
