import { afterEach, describe, expect, it, vi } from "vitest";

import { requestEssayGradingSuggestion } from "@/lib/assessments/client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Essay grading suggestion client", () => {
  const suggestion = {
    criterion_suggestions: [
      { criterion_id: 91, points_awarded: 2, justification: "Mostly accurate." },
      { criterion_id: 92, points_awarded: 1, justification: "Clear response." },
    ],
    overall_feedback: "Add one more supporting detail.",
    suggested_total: 3,
  };

  it("posts an exact empty body and strictly parses the advisory response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(suggestion));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      requestEssayGradingSuggestion(
        7,
        44,
        56,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: true, status: 200, data: suggestion });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/7/submissions/44/answers/56/essay-suggestion",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        body: "{}",
      }),
    );
  });

  it("preserves only the exact safe provider error and rejects malformed success", async () => {
    const unavailable = {
      code: "essay_grading.ai_unavailable",
      detail: "AI grading suggestions are temporarily unavailable. Grade this Essay manually.",
    } as const;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(unavailable, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ ...suggestion, private: true }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      requestEssayGradingSuggestion(
        7,
        44,
        56,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: false, status: 503, error: unavailable });
    await expect(
      requestEssayGradingSuggestion(
        7,
        44,
        56,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: false, status: 502, error: null });
  });
});
