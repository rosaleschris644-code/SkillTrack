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
  parseDocumentQuestionDraftApiError,
  parseDocumentQuestionDraftGenerateResult,
  parseAiQuestionDraftGenerateResult,
} from "@/lib/assessments/types";

const validResult = {
  source: "GEMINI",
  fallback_reason: null,
  drafts: [
    {
      draft_id: "7df57d7c-78f1-4df6-bb75-e30362523be2",
      prompt: "Question",
      points: 1,
      explanation: "Explanation",
      difficulty: "medium",
      skill: { id: 7, code: "SKILL", name: "Skill" },
      choices: [
        { text: "A", is_correct: true },
        { text: "B", is_correct: false },
        { text: "C", is_correct: false },
        { text: "D", is_correct: false },
      ],
    },
  ],
};

const documentBytes = new TextEncoder().encode("document");

async function expectDocumentUploadBody(body: unknown): Promise<File> {
  expect(body).toBeInstanceOf(FormData);
  const formData = body as FormData;
  expect(Array.from(formData.keys())).toEqual([
    "file",
    "skill_id",
    "difficulty",
    "count",
  ]);
  expect(formData.get("skill_id")).toBe("7");
  expect(formData.get("difficulty")).toBe("medium");
  expect(formData.get("count")).toBe("1");

  const file = formData.get("file");
  expect(file).toBeInstanceOf(File);
  const uploadedFile = file as File;
  expect(uploadedFile.name).toBe("lesson.pdf");
  expect(uploadedFile.type).toBe("application/pdf");
  expect(uploadedFile.size).toBe(documentBytes.byteLength);
  expect(Array.from(new Uint8Array(await uploadedFile.arrayBuffer()))).toEqual(
    Array.from(documentBytes),
  );
  return uploadedFile;
}

function documentRequest() {
  const body = new FormData();
  body.set(
    "file",
    new File([documentBytes], "lesson.pdf", { type: "application/pdf" }),
  );
  body.set("skill_id", "7");
  body.set("difficulty", "medium");
  body.set("count", "1");
  const statuses = new Set([400, 502, 503]);
  return requestAssessmentBackend({
    path: "/api/assessments/12/ai-question-drafts/generate-from-document/",
    method: "POST",
    body,
    parseSuccess: (value) =>
      parseDocumentQuestionDraftGenerateResult(value, {
        skillId: 7,
        difficulty: "medium",
        count: 1,
      }),
    expectedSuccessStatuses: new Set([200]),
    passthroughErrorStatuses: statuses,
    typedPassthroughErrorStatuses: statuses,
    parsePassthroughError: parseDocumentQuestionDraftApiError,
  });
}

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

describe("document question draft backend boundary", () => {
  it.each(["GEMINI", "GROQ", "CEREBRAS", "CLOUDFLARE"])("preserves truthful %s metadata through topic and document BFF boundaries", async (source) => {
    const data = { ...validResult, source };
    mocks.requestDjango.mockResolvedValue({ ok: true, status: 200, data });
    const document = await documentRequest();
    expect(document.status).toBe(200);
    expect(await document.json()).toEqual(data);
    const topic = await requestAssessmentBackend({
      path: "/api/assessments/12/ai-question-drafts/generate/", method: "POST",
      body: { topic: "Cells", skill_id: 7, difficulty: "medium", count: 1 },
      parseSuccess: parseAiQuestionDraftGenerateResult,
    });
    expect(topic.status).toBe(200);
    expect(await topic.json()).toEqual(data);
  });
  it("forwards FormData with the server bearer and returns only parsed data", async () => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data: validResult });

    const response = await documentRequest();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const responseBody = await response.json();
    expect(responseBody).toEqual(validResult);
    const [path, options] = mocks.requestDjango.mock.calls[0];
    expect(path).toBe(
      "/api/assessments/12/ai-question-drafts/generate-from-document/",
    );
    expect(options).toEqual(
      expect.objectContaining({
        method: "POST",
        accessToken: "server-access",
      }),
    );
    expect(options.body).toBeInstanceOf(FormData);
    expect(JSON.stringify(responseBody)).not.toContain("server-access");
  });

  it("returns safe authentication failure without contacting Django", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: undefined,
      refresh: undefined,
    });

    const response = await documentRequest();

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      detail: "Authentication required.",
    });
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it("refreshes once, retries once, and rotates refreshed cookies", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: "expired-access",
      refresh: "server-refresh",
    });
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 401, data: null })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { access: "fresh-access", refresh: "fresh-refresh" },
      })
      .mockResolvedValueOnce({ ok: true, status: 200, data: validResult });

    const response = await documentRequest();

    expect(response.status).toBe(200);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(2, "/api/auth/refresh/", {
      method: "POST",
      body: { refresh: "server-refresh" },
    });
    expect(mocks.requestDjango.mock.calls[2][1]).toEqual(
      expect.objectContaining({ accessToken: "fresh-access" }),
    );

    const firstUpload = await expectDocumentUploadBody(
      mocks.requestDjango.mock.calls[0][1].body,
    );
    const retryUpload = await expectDocumentUploadBody(
      mocks.requestDjango.mock.calls[2][1].body,
    );
    expect(Array.from(new Uint8Array(await retryUpload.arrayBuffer()))).toEqual(
      Array.from(new Uint8Array(await firstUpload.arrayBuffer())),
    );
    expect(mocks.replaceRefreshedCookies).toHaveBeenCalledWith(
      expect.any(Response),
      "fresh-access",
      "fresh-refresh",
    );
  });

  it("does not retry beyond the existing single refresh attempt", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: "expired-access",
      refresh: "server-refresh",
    });
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 401, data: null })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { access: "fresh-access" },
      })
      .mockResolvedValueOnce({ ok: false, status: 401, data: null });

    const response = await documentRequest();

    expect(response.status).toBe(401);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.clearAuthCookies).toHaveBeenCalled();
  });

  it.each([
    [400, "document.malformed", "The document could not be read."],
    [502, "document_generation.invalid_response", "The question generator returned an invalid response. Please try again."],
    [503, "ai_draft.generation_unavailable", "Question generation is temporarily unavailable. Please try again."],
  ])("preserves bounded HTTP %i error %s", async (status, code, detail) => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status,
      data: { code, detail },
    });

    const response = await documentRequest();

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({ code, detail });
  });

  it("rejects unknown or malformed upstream error bodies without leaking detail", async () => {
    for (const { status, data, expectedStatus, expectedDetail } of [
      {
        status: 400,
        data: { code: "document.private", detail: "ZIP internals" },
        expectedStatus: 502,
        expectedDetail: "SkillTrack returned an invalid response.",
      },
      {
        status: 502,
        data: { code: "document_generation.invalid_response", detail: "model output" },
        expectedStatus: 502,
        expectedDetail: "SkillTrack returned an invalid response.",
      },
      {
        status: 503,
        data: { detail: "provider quota internals" },
        expectedStatus: 503,
        expectedDetail: "SkillTrack is temporarily unavailable. Please try again.",
      },
      {
        status: 409,
        data: { code: "document.private_conflict", detail: "private" },
        expectedStatus: 502,
        expectedDetail: "SkillTrack returned an invalid response.",
      },
      {
        status: 413,
        data: { detail: "upstream size policy" },
        expectedStatus: 502,
        expectedDetail: "SkillTrack returned an invalid response.",
      },
    ]) {
      mocks.requestDjango.mockResolvedValueOnce({ ok: false, status, data });
      const response = await documentRequest();
      expect(response.status).toBe(expectedStatus);
      await expect(response.json()).resolves.toEqual({ detail: expectedDetail });
    }
  });

  it("keeps unrelated authorization and not-found responses generic", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        data: { detail: "private role policy" },
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        data: { detail: "private ownership detail" },
      });

    const forbidden = await documentRequest();
    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({ detail: "Forbidden." });
    const missing = await documentRequest();
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toEqual({ detail: "Not found." });
  });

  it("fails safely for network failures and malformed or wrong-status successes", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        data: null,
        failure: "network",
      })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { drafts: [] } })
      .mockResolvedValueOnce({ ok: true, status: 201, data: validResult });

    const network = await documentRequest();
    expect(network.status).toBe(503);
    await expect(network.json()).resolves.toEqual({
      detail: "SkillTrack is temporarily unavailable. Please try again.",
    });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const malformed = await documentRequest();
      expect(malformed.status).toBe(502);
      await expect(malformed.json()).resolves.toEqual({
        detail: "SkillTrack returned an invalid response.",
      });
    }
  });
});
