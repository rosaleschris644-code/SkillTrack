import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requestAssessmentBackend: vi.fn(),
  validateMutationOrigin: vi.fn(),
}));

vi.mock("@/lib/assessments/backend", () => ({
  requestAssessmentBackend: (...args: unknown[]) =>
    mocks.requestAssessmentBackend(...args),
}));
vi.mock("@/lib/auth/origin", () => ({
  validateMutationOrigin: (...args: unknown[]) =>
    mocks.validateMutationOrigin(...args),
}));

import {
  handleAddQuestionFromBank,
  handleQuestionBankCreate,
  handleQuestionBankDelete,
  handleQuestionBankDetail,
  handleQuestionBankList,
  handleQuestionBankUpdate,
  handleSaveQuestionToBank,
} from "@/lib/assessments/question-bank-handlers";
import {
  parseAddQuestionFromBankApiError,
  parseQuestionBankCreateApiError,
  parseQuestionBankDetail,
  parseQuestionBankDetailApiError,
  parseQuestionBankListApiError,
  parseQuestionBankPage,
  parseQuestionBankUpdateApiError,
  parseSaveQuestionToBankApiError,
} from "@/lib/assessments/question-bank";
import { parseQuestionRecord } from "@/lib/assessments/types";

const input = {
  curriculum_subject_id: 3,
  question_type: "MCQ",
  difficulty: null,
  prompt: "Prompt",
  explanation: "Explanation",
  points: 1,
  choices: [
    { position: 1, text: "Correct", is_correct: true },
    { position: 2, text: "Incorrect", is_correct: false },
  ],
  skill_ids: [5],
};

const request = (method: string, body?: unknown) =>
  new Request("http://localhost/api/assessments/question-bank", {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  mocks.requestAssessmentBackend.mockReset();
  mocks.validateMutationOrigin.mockReset();
  mocks.validateMutationOrigin.mockReturnValue(null);
  mocks.requestAssessmentBackend.mockResolvedValue(new Response(null, { status: 200 }));
});

describe("Question Bank BFF handlers", () => {
  it("strictly validates and forwards add-from-bank", async () => {
    await handleAddQuestionFromBank(request("POST", { bank_item_id: 7 }), 4);
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith({
      path: "/api/assessments/4/questions/from-bank/",
      method: "POST",
      body: { bank_item_id: 7 },
      parseSuccess: parseQuestionRecord,
      expectedSuccessStatuses: new Set([201]),
      passthroughErrorStatuses: new Set([400, 404, 409]),
      parsePassthroughError: parseAddQuestionFromBankApiError,
    });

    mocks.requestAssessmentBackend.mockClear();
    const invalid = await handleAddQuestionFromBank(
      request("POST", { bank_item_id: 7, prompt: "Injected" }),
      4,
    );
    expect(invalid.status).toBe(400);
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
  });

  it("strictly validates and forwards persisted-question snapshots", async () => {
    const snapshot = {
      question_id: 11,
      creation_request_id: "75d9c16e-949b-4b2c-9295-f1c09c84e593",
      difficulty: "hard",
    };
    await handleSaveQuestionToBank(request("POST", snapshot));
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith({
      path: "/api/assessments/question-bank/from-question/",
      method: "POST",
      body: snapshot,
      parseSuccess: parseQuestionBankDetail,
      expectedSuccessStatuses: new Set([201]),
      passthroughErrorStatuses: new Set([400, 404, 409]),
      parsePassthroughError: parseSaveQuestionToBankApiError,
    });

    mocks.requestAssessmentBackend.mockClear();
    const invalid = await handleSaveQuestionToBank(request("POST", {
      ...snapshot,
      draft_id: "ephemeral",
    }));
    expect(invalid.status).toBe(400);
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();

    await handleSaveQuestionToBank(request("POST", {
      question_id: 11,
      creation_request_id: snapshot.creation_request_id,
    }));
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith(
      expect.objectContaining({ body: { ...snapshot, difficulty: null } }),
    );
  });

  it("forwards a normalized strict list query", async () => {
    await handleQuestionBankList(new Request(
      "http://localhost/api/assessments/question-bank?q=%20atom%20&page_size=10",
    ));
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith({
      path: "/api/assessments/question-bank/?q=atom&page_size=10",
      method: "GET",
      parseSuccess: parseQuestionBankPage,
      expectedSuccessStatuses: new Set([200]),
      passthroughErrorStatuses: new Set([400]),
      parsePassthroughError: parseQuestionBankListApiError,
    });
  });

  it("rejects unknown filters before Django", async () => {
    const response = await handleQuestionBankList(new Request(
      "http://localhost/api/assessments/question-bank?owner=9",
    ));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "question_bank.invalid_filter",
      detail: "The Question Bank filters are invalid.",
    });
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
  });

  it("validates and forwards create with strict status and error contracts", async () => {
    await handleQuestionBankCreate(request("POST", {
      ...input,
      creation_request_id: "75d9c16e-949b-4b2c-9295-f1c09c84e593",
    }));
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith({
      path: "/api/assessments/question-bank/",
      method: "POST",
      body: {
        ...input,
        creation_request_id: "75d9c16e-949b-4b2c-9295-f1c09c84e593",
      },
      parseSuccess: parseQuestionBankDetail,
      expectedSuccessStatuses: new Set([201]),
      passthroughErrorStatuses: new Set([400, 409]),
      parsePassthroughError: parseQuestionBankCreateApiError,
    });
  });

  it("rejects unknown mutation fields without forwarding", async () => {
    const response = await handleQuestionBankCreate(request("POST", {
      ...input,
      creation_request_id: "75d9c16e-949b-4b2c-9295-f1c09c84e593",
      owner: 99,
    }));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "question_bank.invalid_request",
      detail: "The Question Bank request is invalid.",
    });
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
  });

  it("enforces same-origin protection before forwarding mutations", async () => {
    const forbidden = Response.json({ detail: "Forbidden." }, { status: 403 });
    mocks.validateMutationOrigin.mockReturnValue(forbidden);
    await expect(handleQuestionBankCreate(request("POST", input))).resolves.toBe(forbidden);
    await expect(handleQuestionBankUpdate(request("PATCH", input), 7)).resolves.toBe(forbidden);
    await expect(handleQuestionBankDelete(request("DELETE"), 7)).resolves.toBe(forbidden);
    await expect(handleAddQuestionFromBank(request("POST", { bank_item_id: 7 }), 4)).resolves.toBe(forbidden);
    await expect(handleSaveQuestionToBank(request("POST", {
      question_id: 11,
      creation_request_id: "75d9c16e-949b-4b2c-9295-f1c09c84e593",
      difficulty: null,
    }))).resolves.toBe(forbidden);
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
  });

  it("uses strict detail, update, and delete contracts", async () => {
    await handleQuestionBankDetail(7);
    await handleQuestionBankUpdate(request("PATCH", input), 7);
    await handleQuestionBankDelete(request("DELETE"), 7);
    expect(mocks.requestAssessmentBackend.mock.calls.map(([call]) => call)).toEqual([
      expect.objectContaining({
        path: "/api/assessments/question-bank/7/",
        method: "GET",
        parseSuccess: parseQuestionBankDetail,
        expectedSuccessStatuses: new Set([200]),
        parsePassthroughError: parseQuestionBankDetailApiError,
      }),
      expect.objectContaining({
        path: "/api/assessments/question-bank/7/",
        method: "PATCH",
        body: input,
        expectedSuccessStatuses: new Set([200]),
        parsePassthroughError: parseQuestionBankUpdateApiError,
      }),
      expect.objectContaining({
        path: "/api/assessments/question-bank/7/",
        method: "DELETE",
        expectsEmpty: true,
        expectedSuccessStatuses: new Set([204]),
        parsePassthroughError: parseQuestionBankDetailApiError,
      }),
    ]);
  });
});
