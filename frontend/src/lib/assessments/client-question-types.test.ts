import { afterEach, describe, expect, it, vi } from "vitest";

import { createQuestion } from "@/lib/assessments/client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("question type authoring client", () => {
  it("translates the True / False type and skill IDs to the backend contract", async () => {
    const response = {
      id: 11,
      question_type: "TRUE_FALSE",
      prompt: "The Earth orbits the Sun.",
      position: 1,
      points: 2,
      explanation: "",
      accepted_answer_groups: [],
      rubric_criteria: [],
      choices: [
        { id: 21, text: "True", position: 1, is_correct: false },
        { id: 22, text: "False", position: 2, is_correct: false },
      ],
      skills: [{ id: 7, name: "Reasoning", is_active: true }],
    };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(response, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      createQuestion(
        4,
        {
          questionType: "TRUE_FALSE",
          prompt: response.prompt,
          position: 1,
          points: 2,
          skillIds: [7],
        },
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: true, status: 201, data: response });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/4/questions",
      expect.objectContaining({
        method: "POST",
      }),
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      question_type: "TRUE_FALSE",
      prompt: response.prompt,
      position: 1,
      points: 2,
      skill_ids: [7],
    });
  });

  it("rejects an Essay response without its required rubric", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          id: 11,
          question_type: "ESSAY",
          prompt: "Unsupported",
          position: 1,
          points: 1,
          explanation: "",
          accepted_answer_groups: [],
          choices: [],
          skills: [],
        }),
      ),
    );

    await expect(
      createQuestion(
        4,
        {
          questionType: "MCQ",
          prompt: "Question",
          position: 1,
          points: 1,
          skillIds: [],
        },
        new AbortController().signal,
      ),
    ).resolves.toEqual({
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: null,
    });
  });

  it("translates Essay rubric criteria to the backend contract", async () => {
    const response = {
      id: 31,
      question_type: "ESSAY",
      prompt: "Explain the water cycle.",
      position: 1,
      points: 5,
      explanation: "",
      accepted_answer_groups: [],
      rubric_criteria: [
        {
          id: 41,
          position: 1,
          title: "Accuracy",
          description: "Explains the stages accurately.",
          max_points: 5,
        },
      ],
      choices: [],
      skills: [{ id: 7, name: "Reasoning", is_active: true }],
    };
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json(response, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      createQuestion(
        4,
        {
          questionType: "ESSAY",
          prompt: response.prompt,
          position: 1,
          points: 5,
          skillIds: [7],
          rubricCriteria: [
            {
              title: "Accuracy",
              description: "Explains the stages accurately.",
              max_points: 5,
            },
          ],
        },
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: true, status: 201, data: response });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      question_type: "ESSAY",
      prompt: response.prompt,
      position: 1,
      points: 5,
      skill_ids: [7],
      rubric_criteria: [
        {
          title: "Accuracy",
          description: "Explains the stages accurately.",
          max_points: 5,
        },
      ],
    });
  });
});
