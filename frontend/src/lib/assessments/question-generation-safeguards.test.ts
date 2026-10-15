import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requestDjango: vi.fn(), readAuthCookies: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: (...args: unknown[]) => mocks.requestDjango(...args) }));
vi.mock("@/lib/auth/cookies", () => ({
  readAuthCookies: () => mocks.readAuthCookies(),
  clearAuthCookies: (response: Response) => response,
  replaceRefreshedCookies: (response: Response) => response,
}));
vi.mock("@/lib/auth/config", () => ({ getAppOrigin: () => "http://localhost:3000" }));

import { POST as topicPost } from "@/app/api/assessments/[assessmentId]/ai-question-drafts/generate/route";
import { POST as documentPost } from "@/app/api/assessments/[assessmentId]/ai-question-drafts/generate-from-document/route";
import { generateAiQuestionDrafts, generateAssessmentQuestionDraftsFromDocument } from "@/lib/assessments/client";
import { parseAiGenerationGuardError, parseAiQuestionDraftApiError, parseDocumentQuestionDraftApiError } from "@/lib/assessments/types";

const rate = { code: "ai_draft.rate_limited", detail: "Too many question generation requests.", retry_after: 60 };
const duplicate = { code: "ai_draft.generation_in_progress", detail: "Question generation is already in progress for this assessment. Please wait." };

function post(mode: "topic" | "document") {
  const request = new Request("http://localhost:3000/api/assessments/12/generate", {
    method: "POST", headers: {
      Origin: "http://localhost:3000",
      "Content-Type": mode === "topic" ? "application/json" : "multipart/form-data; boundary=test",
    },
    body: mode === "topic" ? JSON.stringify({ topic: "Cells", skill_id: 7, difficulty: "medium", count: 1 }) : "multipart",
  });
  if (mode === "document") {
    const form = new FormData();
    form.set("file", new File(["document"], "lesson.pdf", { type: "application/pdf" }));
    form.set("skill_id", "7"); form.set("difficulty", "medium"); form.set("count", "1");
    vi.spyOn(request, "formData").mockResolvedValue(form);
  }
  return (mode === "topic" ? topicPost : documentPost)(request, {
    params: Promise.resolve({ assessmentId: "12" }),
  });
}

beforeEach(() => {
  mocks.requestDjango.mockReset();
  mocks.readAuthCookies.mockReset();
  mocks.readAuthCookies.mockResolvedValue({ access: "server-access", refresh: undefined });
});
afterEach(() => vi.unstubAllGlobals());

describe("generation safeguards strict contracts", () => {
  it("accepts only exact safe code/detail/status and bounded retry values", () => {
    expect(parseAiGenerationGuardError(rate, 429)).toEqual(rate);
    expect(parseAiGenerationGuardError(duplicate, 409)).toEqual(duplicate);
    for (const payload of [
      { ...rate, extra: "private" }, { ...rate, detail: "private provider exception" },
      { ...rate, retry_after: 0 }, { ...rate, retry_after: 3601 },
      { ...rate, retry_after: 1.5 }, { ...rate, retry_after: "60" },
      { code: rate.code, detail: rate.detail },
      Object.assign(Object.create({ code: rate.code }), { detail: rate.detail, retry_after: 60, extra: true }),
    ]) {
      expect(parseAiGenerationGuardError(payload, 429)).toBeNull();
      expect(parseAiQuestionDraftApiError(payload, 429)).toBeNull();
      expect(parseDocumentQuestionDraftApiError(payload, 429)).toBeNull();
    }
    expect(parseAiGenerationGuardError(rate, 409)).toBeNull();
    expect(parseAiGenerationGuardError(duplicate, 429)).toBeNull();
  });

  it.each(["topic", "document"] as const)("preserves safe %s 429 JSON, Retry-After and no-store", async (mode) => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status: 429, data: rate });
    const response = await post(mode);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(rate);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(1);
  });

  it.each(["topic", "document"] as const)("preserves %s duplicate response without leaking other data", async (mode) => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status: 409, data: duplicate });
    const response = await post(mode);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(duplicate);
  });

  it.each(["topic", "document"] as const)("rejects malformed %s quota errors safely", async (mode) => {
    for (const data of [{ ...rate, detail: "private provider exception" }, { ...rate, retry_after: -1 }, { ...rate, private: "secret" }]) {
      mocks.requestDjango.mockResolvedValue({ ok: false, status: 429, data });
      const response = await post(mode);
      expect(response.status).toBe(502);
      expect(await response.text()).not.toMatch(/private|secret/);
    }
  });

  it.each([401, 403, 503])("preserves existing safe status %s", async (status) => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status, data: null });
    for (const mode of ["topic", "document"] as const) expect((await post(mode)).status).toBe(status);
  });

  it("does not forward without server authentication", async () => {
    mocks.readAuthCookies.mockResolvedValue({});
    expect((await post("topic")).status).toBe(401);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it.each([[429, rate], [409, duplicate]] as const)("both clients preserve safe %s guidance without automatic retry", async (status, error) => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json(error, { status })));
    vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    expect(await generateAiQuestionDrafts(12, { topic: "Cells", skill_id: 7, difficulty: "medium", count: 1 }, signal))
      .toEqual({ ok: false, status, error });
    expect(await generateAssessmentQuestionDraftsFromDocument(12, {
      file: new File(["document"], "lesson.pdf", { type: "application/pdf" }),
      skillId: 7, difficulty: "medium", count: 1,
    }, signal)).toEqual({ ok: false, status, error });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: "same-origin", cache: "no-store", signal });
  });
});
