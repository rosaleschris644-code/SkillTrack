import { afterEach, describe, expect, it, vi } from "vitest";

import {
  addQuestionFromBank,
  listQuestionBankItems,
  saveQuestionToBank,
} from "@/lib/assessments/question-bank-client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Question Bank browser client", () => {
  it("uses the same-origin no-store list route and strictly parses its response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      items: [],
      page: 1,
      page_size: 10,
      total: 0,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(listQuestionBankItems({ q: "atoms", page_size: 10 }, signal))
      .resolves.toEqual({
        ok: true,
        status: 200,
        data: { items: [], page: 1, page_size: 10, total: 0 },
      });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/question-bank?q=atoms&page_size=10",
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal,
      },
    );
  });

  it("fails closed on malformed success and unrecognized error bodies", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ items: [], page: 1 }, { status: 200 }))
      .mockResolvedValueOnce(Response.json({
        code: "question_bank.not_found",
        detail: "database detail",
      }, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(listQuestionBankItems({}, signal)).resolves.toEqual({
      ok: false,
      status: 502,
      error: null,
    });
    await expect(listQuestionBankItems({}, signal)).resolves.toEqual({
      ok: false,
      status: 404,
      error: null,
    });
  });

  it("posts only the bank item id and strictly parses the ordinary question", async () => {
    const question = {
      id: 11,
      question_type: "MCQ",
      prompt: "Copied question",
      position: 2,
      points: 1,
      explanation: "Explanation",
      choices: [
        { id: 21, text: "Yes", position: 1, is_correct: true },
        { id: 22, text: "No", position: 2, is_correct: false },
      ],
      accepted_answer_groups: [],
      rubric_criteria: [],
      skills: [{ id: 5, name: "Evidence", is_active: true }],
    };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(question, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(addQuestionFromBank(4, 7, signal)).resolves.toEqual({
      ok: true,
      status: 201,
      data: question,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/4/questions/from-bank",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal,
        body: JSON.stringify({ bank_item_id: 7 }),
      }),
    );
  });

  it("fails closed on malformed add success and preserves only bounded errors", async () => {
    const bounded = {
      code: "question_bank.invalid_source",
      detail: "This Question Bank item can no longer be added.",
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: 1 }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({
        id: 11,
        prompt: "Copied question",
        position: 2,
        points: 1,
        explanation: "",
        choices: [],
        skills: [],
      }, { status: 200 }))
      .mockResolvedValueOnce(Response.json(bounded, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ ...bounded, detail: "database" }, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(addQuestionFromBank(4, 7, signal)).resolves.toEqual({
      ok: false, status: 502, error: null,
    });
    await expect(addQuestionFromBank(4, 7, signal)).resolves.toEqual({
      ok: false, status: 502, error: null,
    });
    await expect(addQuestionFromBank(4, 7, signal)).resolves.toEqual({
      ok: false, status: 409, error: bounded,
    });
    await expect(addQuestionFromBank(4, 7, signal)).resolves.toEqual({
      ok: false, status: 409, error: null,
    });
  });

  it("saves only a persisted question snapshot with the logical operation UUID", async () => {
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
      difficulty: "medium",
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
    const input = {
      question_id: 11,
      creation_request_id: detail.creation_request_id,
      difficulty: "medium" as const,
    };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(detail, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(saveQuestionToBank(input, signal)).resolves.toEqual({
      ok: true,
      status: 201,
      data: detail,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/question-bank/from-question",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal,
        body: JSON.stringify(input),
      }),
    );
  });

  it("fails closed on malformed snapshot success and unbounded errors", async () => {
    const bounded = {
      code: "question_bank.idempotency_conflict",
      detail: "This creation request conflicts with an existing Question Bank item.",
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: 7 }, { status: 201 }))
      .mockResolvedValueOnce(Response.json(bounded, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ ...bounded, detail: "database" }, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);
    const input = {
      question_id: 11,
      creation_request_id: "75d9c16e-949b-4b2c-9295-f1c09c84e593",
      difficulty: null,
    };
    const signal = new AbortController().signal;

    await expect(saveQuestionToBank(input, signal)).resolves.toEqual({
      ok: false, status: 502, error: null,
    });
    await expect(saveQuestionToBank(input, signal)).resolves.toEqual({
      ok: false, status: 409, error: bounded,
    });
    await expect(saveQuestionToBank(input, signal)).resolves.toEqual({
      ok: false, status: 409, error: null,
    });
  });
});
