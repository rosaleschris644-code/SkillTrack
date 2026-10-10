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
  parseQuestionBankDetail,
  parseSaveQuestionToBankApiError,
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
      question_type: "MCQ",
      prompt: "Copied question",
      position: 2,
      points: 1,
      explanation: "",
      choices: [],
      accepted_answer_groups: [],
      rubric_criteria: [],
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

  it("enforces the persisted-question snapshot success and error boundary", async () => {
    const detail = {
      id: 7,
      curriculum_subject: {
        id: 3,
        framework: { id: 1, code: "K12", name: "K-12" },
        subject: { id: 2, name: "Science" },
        grade_level: { id: 4, name: "Grade 8", position: 8 },
        course_type: null,
        track: null,
        cluster: "",
        is_active: true,
      },
      question_type: "MCQ",
      difficulty: null,
      prompt: "Persisted question",
      explanation: "",
      points: 1,
      skills: [{ id: 5, name: "Evidence" }],
      choices: [
        { position: 1, text: "Yes", is_correct: true },
        { position: 2, text: "No", is_correct: false },
      ],
      creation_request_id: "75d9c16e-949b-4b2c-9295-f1c09c84e593",
      created_at: "2026-10-05T01:00:00Z",
      updated_at: "2026-10-05T02:00:00Z",
    };
    const bounded = {
      code: "question_bank.invalid_source",
      detail: "This Question Bank item can no longer be added.",
    };
    const snapshotRequest = () => requestAssessmentBackend({
      path: "/api/assessments/question-bank/from-question/",
      method: "POST",
      body: {
        question_id: 11,
        creation_request_id: detail.creation_request_id,
        difficulty: null,
      },
      parseSuccess: parseQuestionBankDetail,
      expectedSuccessStatuses: new Set([201]),
      passthroughErrorStatuses: new Set([400, 404, 409]),
      parsePassthroughError: parseSaveQuestionToBankApiError,
    });
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: true, status: 201, data: detail })
      .mockResolvedValueOnce({ ok: true, status: 200, data: detail })
      .mockResolvedValueOnce({ ok: false, status: 409, data: bounded })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        data: { ...bounded, detail: "database constraint" },
      });

    expect((await snapshotRequest()).status).toBe(201);
    expect((await snapshotRequest()).status).toBe(502);
    const recognized = await snapshotRequest();
    expect(recognized.status).toBe(409);
    await expect(recognized.json()).resolves.toEqual(bounded);
    expect((await snapshotRequest()).status).toBe(502);
  });
});
