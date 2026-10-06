import { describe, expect, it } from "vitest";

import {
  parseAddQuestionFromBankApiError,
  parseAddQuestionFromBankInput,
  parseQuestionBankApiError,
  parseQuestionBankCreateApiError,
  parseQuestionBankCreateInput,
  parseQuestionBankDetail,
  parseQuestionBankListApiError,
  parseQuestionBankListQuery,
  parseQuestionBankPage,
  parseQuestionBankUpdateInput,
  parseSaveQuestionToBankApiError,
  parseSaveQuestionToBankInput,
} from "@/lib/assessments/question-bank";

const listItem = {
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
  difficulty: "medium",
  prompt: "Which change is chemical?",
  points: 1,
  skills: [{ id: 5, name: "Classify changes" }],
  created_at: "2026-10-05T01:00:00Z",
  updated_at: "2026-10-05T02:00:00Z",
};

const detail = {
  ...listItem,
  explanation: "Burning creates new substances.",
  choices: [
    { position: 1, text: "Melting ice", is_correct: false },
    { position: 2, text: "Burning paper", is_correct: true },
  ],
  creation_request_id: "75d9c16e-949b-4b2c-9295-f1c09c84e593",
};

const createInput = {
  curriculum_subject_id: 3,
  question_type: "MCQ",
  difficulty: "medium",
  prompt: "Which change is chemical?",
  explanation: "Burning creates new substances.",
  points: 1,
  choices: detail.choices,
  skill_ids: [5],
  creation_request_id: detail.creation_request_id,
};

describe("Question Bank strict contracts", () => {
  it("parses light paginated list items without accepting detail fields", () => {
    expect(parseQuestionBankPage({ items: [listItem], page: 1, page_size: 25, total: 1 }))
      .toEqual({ items: [listItem], page: 1, page_size: 25, total: 1 });
    expect(parseQuestionBankPage({
      items: [{ ...listItem, choices: [] }],
      page: 1,
      page_size: 25,
      total: 1,
    })).toBeNull();
  });

  it("rejects unsafe numeric identifiers and aggregate values", () => {
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    expect(parseQuestionBankDetail({ ...detail, id: unsafe })).toBeNull();
    expect(parseQuestionBankDetail({
      ...detail,
      curriculum_subject: { ...detail.curriculum_subject, id: unsafe },
    })).toBeNull();
    expect(parseQuestionBankDetail({
      ...detail,
      skills: [{ ...detail.skills[0], id: unsafe }],
    })).toBeNull();
    expect(parseQuestionBankDetail({
      ...detail,
      choices: [{ ...detail.choices[0], position: unsafe }],
    })).toBeNull();
    expect(parseQuestionBankDetail({ ...detail, points: unsafe })).toBeNull();
  });

  it("parses the exact full detail shape and rejects unknown or malformed fields", () => {
    expect(parseQuestionBankDetail(detail)).toEqual(detail);
    expect(parseQuestionBankDetail({ ...detail, answer_key: "secret" })).toBeNull();
    expect(parseQuestionBankDetail({ ...detail, points: true })).toBeNull();
    expect(parseQuestionBankDetail({
      ...detail,
      choices: [{ position: 1, text: "A", is_correct: "yes" }],
    })).toBeNull();
  });

  it("requires complete strict create and update aggregates", () => {
    expect(parseQuestionBankCreateInput(createInput)).toEqual(createInput);
    const updateInput: Record<string, unknown> = { ...createInput };
    delete updateInput.creation_request_id;
    expect(parseQuestionBankUpdateInput(updateInput)).toEqual(updateInput);
    expect(parseQuestionBankCreateInput({ ...createInput, owner: 9 })).toBeNull();
    expect(parseQuestionBankCreateInput({ ...createInput, points: 1.5 })).toBeNull();
    expect(parseQuestionBankUpdateInput({ ...updateInput, creation_request_id: detail.creation_request_id }))
      .toBeNull();
  });

  it("accepts only the exact add-from-bank input and bounded errors", () => {
    expect(parseAddQuestionFromBankInput({ bank_item_id: 7 })).toEqual({ bank_item_id: 7 });
    for (const value of [0, -1, 1.5, true, "7", Number.MAX_SAFE_INTEGER + 1]) {
      expect(parseAddQuestionFromBankInput({ bank_item_id: value })).toBeNull();
    }
    expect(parseAddQuestionFromBankInput({ bank_item_id: 7, prompt: "Injected" })).toBeNull();

    const mismatch = {
      code: "question_bank.curriculum_mismatch",
      detail: "This Question Bank item does not match the assessment curriculum.",
    };
    expect(parseAddQuestionFromBankApiError(mismatch, 409)).toEqual(mismatch);
    expect(parseAddQuestionFromBankApiError(mismatch, 400)).toBeNull();
    expect(parseAddQuestionFromBankApiError({ ...mismatch, detail: "database" }, 409)).toBeNull();
  });

  it("strictly parses persisted-question snapshot input and bounded errors", () => {
    const input = {
      question_id: 11,
      creation_request_id: detail.creation_request_id,
      difficulty: "hard",
    };
    expect(parseSaveQuestionToBankInput(input)).toEqual(input);
    expect(parseSaveQuestionToBankInput({
      question_id: 11,
      creation_request_id: detail.creation_request_id,
    })).toEqual({ ...input, difficulty: null });
    for (const questionId of [0, -1, 1.5, true, "11", Number.MAX_SAFE_INTEGER + 1]) {
      expect(parseSaveQuestionToBankInput({ ...input, question_id: questionId })).toBeNull();
    }
    expect(parseSaveQuestionToBankInput({ ...input, difficulty: "expert" })).toBeNull();
    expect(parseSaveQuestionToBankInput({ ...input, draft_id: "ephemeral" })).toBeNull();

    const invalidSource = {
      code: "question_bank.invalid_source",
      detail: "This Question Bank item can no longer be added.",
    };
    expect(parseSaveQuestionToBankApiError(invalidSource, 409)).toEqual(invalidSource);
    expect(parseSaveQuestionToBankApiError(invalidSource, 400)).toBeNull();
    expect(parseSaveQuestionToBankApiError(
      { ...invalidSource, detail: "database" },
      409,
    )).toBeNull();
  });

  it("rejects unsafe create aggregate identifiers and positions", () => {
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    expect(parseQuestionBankCreateInput({
      ...createInput,
      curriculum_subject_id: unsafe,
    })).toBeNull();
    expect(parseQuestionBankCreateInput({
      ...createInput,
      skill_ids: [unsafe],
    })).toBeNull();
    expect(parseQuestionBankCreateInput({
      ...createInput,
      choices: [{ ...detail.choices[0], position: unsafe }],
    })).toBeNull();
  });

  it("rejects unsafe pagination metadata and an over-limit upstream page size", () => {
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    const page = { items: [], page: 1, page_size: 50, total: 0 };
    expect(parseQuestionBankPage(page)).toEqual(page);
    expect(parseQuestionBankPage({ ...page, page: unsafe })).toBeNull();
    expect(parseQuestionBankPage({ ...page, page_size: unsafe })).toBeNull();
    expect(parseQuestionBankPage({ ...page, total: unsafe })).toBeNull();
    expect(parseQuestionBankPage({ ...page, page_size: 51 })).toBeNull();
  });

  it("accepts only the fixed domain error code/detail/status combinations", () => {
    const conflict = {
      code: "question_bank.idempotency_conflict",
      detail: "This creation request conflicts with an existing Question Bank item.",
    };
    expect(parseQuestionBankApiError(conflict, 409)).toEqual(conflict);
    expect(parseQuestionBankApiError(conflict, 400)).toBeNull();
    expect(parseQuestionBankApiError({ ...conflict, detail: "database detail" }, 409))
      .toBeNull();
    expect(parseQuestionBankApiError({ ...conflict, token: "secret" }, 409)).toBeNull();
    const invalidFilter = {
      code: "question_bank.invalid_filter",
      detail: "The Question Bank filters are invalid.",
    };
    expect(parseQuestionBankListApiError(invalidFilter, 400)).toEqual(invalidFilter);
    expect(parseQuestionBankCreateApiError(invalidFilter, 400)).toBeNull();
  });

  it("normalizes supported list filters and preserves combined filters", () => {
    const parsed = parseQuestionBankListQuery(new URLSearchParams(
      "q=%20chemical%20&grade_level_id=8&subject_id=2&curriculum_subject_id=3" +
      "&skill_id=5&question_type=MCQ&difficulty=unspecified&page=2&page_size=10",
    ));
    expect(parsed?.toString()).toBe(
      "q=chemical&grade_level_id=8&subject_id=2&curriculum_subject_id=3" +
      "&skill_id=5&page=2&page_size=10&question_type=MCQ&difficulty=unspecified",
    );
  });

  it.each([
    "unknown=x",
    "page=0",
    "page=true",
    "page_size=51",
    "question_type=ESSAY",
    "difficulty=expert",
    "skill_id=1&skill_id=2",
  ])("rejects invalid list query %s", (query) => {
    expect(parseQuestionBankListQuery(new URLSearchParams(query))).toBeNull();
  });
});
