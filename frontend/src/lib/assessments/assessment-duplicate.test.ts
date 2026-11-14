import { afterEach, describe, expect, it, vi } from "vitest";

import { duplicateAssessment } from "@/lib/assessments/client";
import {
  parseAssessmentDuplicateApiError,
  parseAssessmentDuplicateResult,
} from "@/lib/assessments/types";

const duplicate = {
  id: 19,
  created_by: 3,
  title: "Matter check (Copy)",
  description: "Reusable description",
  instructions: "Choose the best answer.",
  subject: "Science",
  grade_level: "Grade 7",
  curriculum_subject: {
    id: 8,
    is_active: true,
    framework: { id: 2, code: "SCI", name: "Science Framework" },
    grade_level: { id: 7, name: "Grade 7", position: 7 },
    subject: { id: 4, name: "Science" },
    course_type: null,
    track: null,
    cluster: "",
  },
  status: "DRAFT",
  duration_minutes: 30,
  randomize_delivery_order: true,
  result_release_mode: "MANUAL",
  results_released_at: null,
  total_points: 0,
  created_at: "2026-10-06T01:00:00Z",
  updated_at: "2026-10-06T01:00:00Z",
  questions: [],
} as const;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("assessment duplicate contracts", () => {
  it("accepts the actual nonempty Django question payload and preserves a non-default review policy", async () => {
    const payload = { ...duplicate, answer_review_policy: "IMMEDIATE", total_points: 1, questions: [{
      id: 41, question_type: "MCQ", prompt: "Which?", position: 1, points: 1, explanation: "Reason",
      choices: [{ id: 51, text: "Yes", position: 1, is_correct: true }, { id: 52, text: "No", position: 2, is_correct: false }],
      accepted_answer_groups: [], rubric_criteria: [], skills: [],
    }] };
    expect(parseAssessmentDuplicateResult(payload)).toEqual(payload);
    const fetch = vi.fn().mockResolvedValue(Response.json(payload, { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    expect(await duplicateAssessment(7, new AbortController().signal)).toEqual({ ok: true, status: 201, data: payload });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(parseAssessmentDuplicateResult({ ...payload, questions: [{ ...payload.questions[0], rubric_criteria: [{ private: "unexpected" }] }] })).toBeNull();
  });
  it("accepts only the exact canonical new-draft response", () => {
    const parsed = parseAssessmentDuplicateResult(duplicate);
    expect(parsed).toEqual(duplicate);
    expect(parseAssessmentDuplicateResult(parsed)).toEqual(duplicate);
    expect(
      parseAssessmentDuplicateResult({ ...duplicate, status: "PUBLISHED" }),
    ).toBeNull();
    expect(
      parseAssessmentDuplicateResult({
        ...duplicate,
        curriculum_subject: null,
      }),
    ).toBeNull();
    expect(
      parseAssessmentDuplicateResult({ ...duplicate, source_id: 4 }),
    ).toBeNull();
    expect(
      parseAssessmentDuplicateResult({
        ...duplicate,
        questions: [
          {
            id: 1,
            prompt: "Question",
            position: 1,
            points: 1,
            explanation: "Explanation",
            choices: [
              {
                id: 2,
                text: "Choice",
                position: 1,
                is_correct: true,
                internal: "unsafe",
              },
            ],
            skills: [],
          },
        ],
        total_points: 1,
      }),
    ).toBeNull();
    const missing = { ...duplicate } as Record<string, unknown>;
    Reflect.deleteProperty(missing, "questions");
    expect(parseAssessmentDuplicateResult(missing)).toBeNull();
  });

  it("requires the exact positive safe grade-level position contract", () => {
    const withGradeLevel = (gradeLevel: unknown) =>
      parseAssessmentDuplicateResult({
        ...duplicate,
        curriculum_subject: {
          ...duplicate.curriculum_subject,
          grade_level: gradeLevel,
        },
      });

    expect(
      withGradeLevel({ id: 7, name: "Grade 7", position: 7 }),
    ).toEqual(duplicate);
    expect(withGradeLevel({ id: 7, name: "Grade 7" })).toBeNull();
    expect(
      withGradeLevel({ id: 7, name: "Grade 7", position: "7" }),
    ).toBeNull();
    expect(
      withGradeLevel({
        id: 7,
        name: "Grade 7",
        position: Number.MAX_SAFE_INTEGER + 1,
      }),
    ).toBeNull();
    expect(
      withGradeLevel({ id: 7, name: "Grade 7", position: 0 }),
    ).toBeNull();
    expect(
      withGradeLevel({
        id: 7,
        name: "Grade 7",
        position: 7,
        internal: "unsafe",
      }),
    ).toBeNull();
  });

  it("accepts only bounded errors at their exact statuses", () => {
    const invalidRequest = {
      code: "assessment.invalid_request",
      detail: "The duplicate assessment request must be an empty JSON object.",
    } as const;
    const notFound = {
      code: "assessment.not_found",
      detail: "Assessment not found.",
    } as const;
    const invalidSource = {
      code: "assessment.invalid_source",
      detail:
        "This assessment cannot be duplicated because its reusable content is no longer valid.",
    } as const;

    expect(parseAssessmentDuplicateApiError(invalidRequest, 400)).toEqual(
      invalidRequest,
    );
    expect(parseAssessmentDuplicateApiError(notFound, 404)).toEqual(notFound);
    expect(parseAssessmentDuplicateApiError(invalidSource, 409)).toEqual(
      invalidSource,
    );
    expect(parseAssessmentDuplicateApiError(invalidSource, 400)).toBeNull();
    expect(
      parseAssessmentDuplicateApiError(
        { ...invalidSource, private_detail: "unsafe" },
        409,
      ),
    ).toBeNull();
  });

  it("posts an exact empty object and accepts only HTTP 201", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(duplicate, { status: 201 }))
      .mockResolvedValueOnce(Response.json(duplicate, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      duplicateAssessment(7, new AbortController().signal),
    ).resolves.toEqual({ ok: true, status: 201, data: duplicate });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/assessments/7/duplicate",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        body: "{}",
      }),
    );
    await expect(
      duplicateAssessment(7, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 502, error: null });
  });

  it("preserves exact bounded errors and rejects malformed known errors", async () => {
    const invalidSource = {
      code: "assessment.invalid_source",
      detail:
        "This assessment cannot be duplicated because its reusable content is no longer valid.",
    } as const;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(invalidSource, { status: 409 }))
      .mockResolvedValueOnce(
        Response.json({ ...invalidSource, detail: "private" }, { status: 409 }),
      )
      .mockResolvedValueOnce(
        Response.json({ detail: "Not found." }, { status: 404 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      duplicateAssessment(7, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 409, error: invalidSource });
    await expect(
      duplicateAssessment(7, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 502, error: null });
    await expect(
      duplicateAssessment(7, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 502, error: null });
  });

  it.each([401, 403, 503])(
    "preserves safe failure status %s without exposing its body",
    async (status) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          Response.json({ detail: "not exposed" }, { status }),
        ),
      );
      await expect(
        duplicateAssessment(7, new AbortController().signal),
      ).resolves.toEqual({ ok: false, status, error: null });
    },
  );
});
