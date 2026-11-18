import { afterEach, describe, expect, it, vi } from "vitest";

import { generateAiQuestionDrafts, generateAssessmentQuestionDraftsFromDocument } from "@/lib/assessments/client";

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

afterEach(() => vi.unstubAllGlobals());

describe("document question draft browser client", () => {
  it.each(["TRUE_FALSE", "SHORT_ANSWER", "ENUMERATION", "ESSAY"] as const)(
    "transmits %s and validates its returned type through the actual client",
    async (questionType) => {
      const questionData = questionType === "TRUE_FALSE" ? { question_type: questionType, correct_answer: true }
        : questionType === "ESSAY" ? { question_type: questionType, rubric_criteria: [{ title: "Accuracy", description: "Uses source.", max_points: 1 }] }
        : { question_type: questionType, accepted_answer_groups: [{ alternatives: ["cells"] }] };
      const data = { ...validResult, drafts: [{ ...validResult.drafts[0], choices: [], question_data: questionData, source_quote: "Cells form tissue." }] };
      const fetchMock = vi.fn().mockResolvedValue(Response.json(data));
      vi.stubGlobal("fetch", fetchMock);
      const result = await generateAssessmentQuestionDraftsFromDocument(12, {
        file: new File(["document"], "lesson.pdf", { type: "application/pdf" }), skillId: 7,
        difficulty: "medium", count: 1, questionType,
      }, new AbortController().signal);
      expect(result).toEqual({ ok: true, status: 200, data });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect((fetchMock.mock.calls[0][1].body as FormData).get("question_type")).toBe(questionType);
    },
  );
  it.each(["GEMINI", "GROQ", "CEREBRAS", "CLOUDFLARE"])("preserves %s through both browser loaders", async (source) => {
    const data = { ...validResult, source };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(Response.json(data))));
    const signal = new AbortController().signal;
    await expect(generateAiQuestionDrafts(12, { topic: "Cells", skill_id: 7, difficulty: "medium", count: 1 }, signal))
      .resolves.toEqual({ ok: true, status: 200, data });
    await expect(generateAssessmentQuestionDraftsFromDocument(12, {
      file: new File(["document"], "lesson.pdf", { type: "application/pdf" }),
      skillId: 7, difficulty: "medium", count: 1,
    }, signal)).resolves.toEqual({ ok: true, status: 200, data });
  });
  it("posts exact FormData to the same-origin BFF with AbortSignal", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(validResult));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;
    const file = new File(["document"], "lesson.pdf", {
      type: "application/pdf",
    });

    await expect(
      generateAssessmentQuestionDraftsFromDocument(
        12,
        { file, skillId: 7, difficulty: "medium", count: 1 },
        signal,
      ),
    ).resolves.toEqual({ ok: true, status: 200, data: validResult });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [path, options] = fetchMock.mock.calls[0];
    expect(path).toBe(
      "/api/assessments/12/ai-question-drafts/generate-from-document",
    );
    expect(options).toEqual(
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal,
      }),
    );
    expect(options.headers).toBeUndefined();
    expect(options.body).toBeInstanceOf(FormData);
    const body = options.body as FormData;
    expect(Array.from(body.keys())).toEqual([
      "file",
      "skill_id",
      "difficulty",
      "count",
    ]);
    const forwardedFile = body.get("file") as File;
    expect(forwardedFile.name).toBe(file.name);
    expect(forwardedFile.type).toBe(file.type);
    expect(forwardedFile.size).toBe(file.size);
    expect(body.get("skill_id")).toBe("7");
    expect(body.get("difficulty")).toBe("medium");
    expect(body.get("count")).toBe("1");
  });

  it("fails closed on malformed document success data", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...validResult, source: "RULE_BASED" }))
      .mockResolvedValueOnce(
        Response.json({
          ...validResult,
          drafts: [{ ...validResult.drafts[0], draft_id: "not-a-uuid" }],
        }),
      )
      .mockResolvedValueOnce(Response.json(validResult, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const input = {
      file: new File(["document"], "lesson.pdf", { type: "application/pdf" }),
      skillId: 7,
      difficulty: "medium" as const,
      count: 1 as const,
    };

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(
        generateAssessmentQuestionDraftsFromDocument(
          12,
          input,
          new AbortController().signal,
        ),
      ).resolves.toEqual({ ok: false, status: 502, error: null });
    }
  });

  it("preserves only exact bounded errors", async () => {
    const bounded = {
      code: "document.encrypted",
      detail: "Encrypted or password-protected documents are not supported.",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(bounded, { status: 400 }))
      .mockResolvedValueOnce(
        Response.json(
          { ...bounded, detail: "pypdf internal exception" },
          { status: 400 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const input = {
      file: new File(["document"], "lesson.pdf", { type: "application/pdf" }),
      skillId: 7,
      difficulty: "medium" as const,
      count: 1 as const,
    };

    await expect(
      generateAssessmentQuestionDraftsFromDocument(
        12,
        input,
        new AbortController().signal,
      ),
    ).resolves.toEqual({
      ok: false,
      status: 400,
      error: bounded,
    });
    await expect(
      generateAssessmentQuestionDraftsFromDocument(
        12,
        input,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: false, status: 400, error: null });
  });

  it("handles malformed JSON without exposing response text", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response("<html>upstream failure</html>", { status: 502 }),
        )
        .mockResolvedValueOnce(
          new Response("not json", {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        ),
    );
    const input = {
      file: new File(["document"], "lesson.pdf", { type: "application/pdf" }),
      skillId: 7,
      difficulty: "medium" as const,
      count: 1 as const,
    };

    await expect(
      generateAssessmentQuestionDraftsFromDocument(
        12,
        input,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: false, status: 502, error: null });
    await expect(
      generateAssessmentQuestionDraftsFromDocument(
        12,
        input,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: false, status: 502, error: null });
  });
});
