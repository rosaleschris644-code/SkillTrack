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
  parseAddQuestionFromBankApiError,
  parseQuestionBankApiError,
} from "@/lib/assessments/question-bank";
import { parseQuestionRecord } from "@/lib/assessments/types";

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({ access: "access", refresh: undefined });
  mocks.requestDjango.mockReset();
});

describe("Question Bank backend boundary", () => {
  const request = () => requestAssessmentBackend({
    path: "/api/assessments/question-bank/",
    method: "POST",
    parseSuccess: (value: unknown) => value === "valid" ? { value } : null,
    expectedSuccessStatuses: new Set([201]),
    passthroughErrorStatuses: new Set([400, 409]),
    parsePassthroughError: parseQuestionBankApiError,
  });

  it("requires the exact successful status and a valid parsed body", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: true, status: 201, data: "valid" })
      .mockResolvedValueOnce({ ok: true, status: 200, data: "valid" })
      .mockResolvedValueOnce({ ok: true, status: 201, data: "malformed" });

    expect((await request()).status).toBe(201);
    for (let call = 0; call < 2; call += 1) {
      const response = await request();
      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({
        detail: "SkillTrack returned an invalid response.",
      });
    }
  });

  it("passes only exact bounded errors and rejects provider/internal details", async () => {
    const conflict = {
      code: "question_bank.idempotency_conflict",
      detail: "This creation request conflicts with an existing Question Bank item.",
    };
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 409, data: conflict })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        data: { ...conflict, detail: "duplicate key value violates constraint" },
      });

    const recognized = await request();
    expect(recognized.status).toBe(409);
    await expect(recognized.json()).resolves.toEqual(conflict);

    const malformed = await request();
    expect(malformed.status).toBe(502);
    await expect(malformed.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });

  it("enforces the add-from-bank status, response, and operation-specific error boundary", async () => {
    const question = {
      id: 11,
      prompt: "Copied question",
      position: 2,
      points: 1,
      explanation: "",
      choices: [],
      skills: [],
    };
    const conflict = {
      code: "question_bank.curriculum_mismatch",
      detail: "This Question Bank item does not match the assessment curriculum.",
    };
    const addRequest = () => requestAssessmentBackend({
      path: "/api/assessments/4/questions/from-bank/",
      method: "POST",
      body: { bank_item_id: 7 },
      parseSuccess: parseQuestionRecord,
      expectedSuccessStatuses: new Set([201]),
      passthroughErrorStatuses: new Set([400, 404, 409]),
      parsePassthroughError: parseAddQuestionFromBankApiError,
    });
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: true, status: 201, data: question })
      .mockResolvedValueOnce({ ok: true, status: 200, data: question })
      .mockResolvedValueOnce({ ok: false, status: 409, data: conflict })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        data: {
          code: "question_bank.idempotency_conflict",
          detail: "This creation request conflicts with an existing Question Bank item.",
        },
      });

    expect((await addRequest()).status).toBe(201);
    expect((await addRequest()).status).toBe(502);
    const recognized = await addRequest();
    expect(recognized.status).toBe(409);
    await expect(recognized.json()).resolves.toEqual(conflict);
    expect((await addRequest()).status).toBe(502);
  });
});
