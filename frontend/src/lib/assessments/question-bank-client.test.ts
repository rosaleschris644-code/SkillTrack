import { afterEach, describe, expect, it, vi } from "vitest";

import {
  addQuestionFromBank,
  listQuestionBankItems,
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
      prompt: "Copied question",
      position: 2,
      points: 1,
      explanation: "Explanation",
      choices: [
        { id: 21, text: "Yes", position: 1, is_correct: true },
        { id: 22, text: "No", position: 2, is_correct: false },
      ],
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
});
