import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  clearAuthCookies: vi.fn((response: Response) => response),
  readAuthCookies: vi.fn(),
  replaceRefreshedCookies: vi.fn(
    (response: Response, access: string, refresh?: string) => {
      void access;
      void refresh;
      return response;
    },
  ),
  requestDjango: vi.fn(),
}));

vi.mock("@/lib/auth/backend", () => ({
  requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
}));
vi.mock("@/lib/auth/cookies", () => ({
  clearAuthCookies: (response: Response) => mocks.clearAuthCookies(response),
  readAuthCookies: () => mocks.readAuthCookies(),
  replaceRefreshedCookies: (
    response: Response,
    access: string,
    refresh?: string,
  ) => mocks.replaceRefreshedCookies(response, access, refresh),
}));

import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseStudentDraftApiError,
  parseStudentDraftSnapshot,
} from "@/lib/assessments/types";

const emptySnapshot = { revision: 0, updated_at: null, answers: [] };
const savedSnapshot = {
  revision: 2,
  updated_at: "2026-09-28T08:30:00Z",
  answers: [{ question_id: 11, choice_id: 22 }],
};

const draftRequest = (method: "GET" | "PUT" = "GET") =>
  requestAssessmentBackend({
    path: "/api/assessments/assigned/7/draft/",
    method,
    ...(method === "PUT"
      ? {
          body: { revision: 1, answers: savedSnapshot.answers },
        }
      : {}),
    parseSuccess: parseStudentDraftSnapshot,
    passthroughErrorStatuses: new Set([400, 403, 409]),
    parsePassthroughError: parseStudentDraftApiError,
  });

beforeEach(() => {
  mocks.clearAuthCookies.mockClear();
  mocks.readAuthCookies.mockReset();
  mocks.readAuthCookies.mockResolvedValue({
    access: "server-access",
    refresh: undefined,
  });
  mocks.replaceRefreshedCookies.mockClear();
  mocks.requestDjango.mockReset();
});

describe("student draft BFF backend boundary", () => {
  it.each([
    ["empty GET", "GET" as const, emptySnapshot],
    ["saved GET", "GET" as const, savedSnapshot],
    ["successful PUT", "PUT" as const, savedSnapshot],
  ])("strictly returns an approved %s snapshot", async (_label, method, data) => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data });

    const response = await draftRequest(method);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(data);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("keeps authentication tokens server-side", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: "private-access-token",
      refresh: undefined,
    });
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: emptySnapshot,
    });

    const response = await draftRequest();

    expect(response.status).toBe(200);
    expect(mocks.requestDjango).toHaveBeenCalledWith(
      "/api/assessments/assigned/7/draft/",
      {
        method: "GET",
        body: undefined,
        accessToken: "private-access-token",
      },
    );
    expect(JSON.stringify(await response.json())).not.toContain(
      "private-access-token",
    );
  });

  it("returns safe authentication failure without contacting Django", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: undefined,
      refresh: undefined,
    });

    const response = await draftRequest();

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      detail: "Authentication required.",
    });
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it.each([
    [
      400,
      {
        code: "draft.malformed_answer",
        detail:
          "Each draft answer must name a question and its selected choice.",
      },
    ],
    [
      403,
      {
        code: "assignment.deadline_passed",
        detail: "The deadline for this assessment has passed.",
      },
    ],
    [
      409,
      {
        code: "draft.version_conflict",
        detail: "This draft has changed. Reload it before saving again.",
      },
    ],
    [
      409,
      {
        code: "submission.already_submitted",
        detail: "This assessment has already been submitted.",
      },
    ],
  ])("preserves approved HTTP %i draft errors", async (status, data) => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: false, status, data });

    const response = await draftRequest("PUT");

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual(data);
  });

  it("keeps unrelated authorization failures generic", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 403,
      data: { code: "permission.denied", detail: "private policy" },
    });

    const response = await draftRequest();

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ detail: "Forbidden." });
  });

  it("rejects unapproved or malformed passthrough errors", async () => {
    for (const { status, data } of [
      {
        status: 400,
        data: { code: "draft.private", detail: "database detail" },
      },
      {
        status: 409,
        data: {
          code: "draft.version_conflict",
          detail: "private conflict detail",
        },
      },
      {
        status: 400,
        data: { token: "private-token" },
      },
    ]) {
      mocks.requestDjango.mockResolvedValueOnce({ ok: false, status, data });
      const response = await draftRequest("PUT");
      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({
        detail: "SkillTrack returned an invalid response.",
      });
    }
  });

  it("rejects malformed or overexposed successful Django responses", async () => {
    for (const data of [
      { revision: 1, updated_at: null, answers: "invalid" },
      { ...savedSnapshot, score: 100 },
      {
        ...savedSnapshot,
        answers: [{ ...savedSnapshot.answers[0], is_correct: true }],
      },
    ]) {
      mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data });
      const response = await draftRequest();
      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({
        detail: "SkillTrack returned an invalid response.",
      });
    }
  });

  it("preserves safe not-found and service-unavailable behavior", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 404, data: {} })
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        data: { detail: "private upstream detail" },
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        data: null,
        failure: "network",
      });

    const notFound = await draftRequest();
    expect(notFound.status).toBe(404);
    await expect(notFound.json()).resolves.toEqual({ detail: "Not found." });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const unavailable = await draftRequest();
      expect(unavailable.status).toBe(503);
      await expect(unavailable.json()).resolves.toEqual({
        detail: "SkillTrack is temporarily unavailable. Please try again.",
      });
    }
  });
});
