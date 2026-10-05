import { afterEach, describe, expect, it, vi } from "vitest";

import { listQuestionBankItems } from "@/lib/assessments/question-bank-client";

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
});
