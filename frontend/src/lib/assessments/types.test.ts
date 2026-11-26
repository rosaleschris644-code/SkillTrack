import { describe, expect, it } from "vitest";

import {
  parseAssessmentDetail,
  parseAssessmentLifecycleApiError,
  parseAssessmentLifecycleResult,
  parseAssessmentArchiveApiError,
  parseAssessmentArchiveResult,
  parseAssessmentResultReleaseApiError,
  parseAssessmentResultReleaseResult,
  parseManagedAssessmentList,
  parseQuestionRecord,
  parseStudentAssessmentDetail,
  parseStudentQuestionRecord,
  parseStudentAssignmentListItem,
  parseStudentDraftApiError,
  parseStudentDraftSnapshot,
  parseStudentDraftWriteInput,
  parseAssignmentSchedulingApiError,
  parseAssignmentTimerGateApiError,
  parseStudentAssessmentStartApiError,
  parseStudentAssessmentTiming,
  parseStudentSubmitPassthroughError,
  parseStudentResultPassthroughError,
  parseStudentSubmissionResponse,
  parseRetakeGrantApiError,
  parseRetakeGrantRecord,
  parseTeacherAssignmentListItem,
  parseTeacherResultDetail,
  parseTeacherResultListItem,
  parseGradingApiError,
  parseEssayGradingSuggestion,
  parseEssayGradingSuggestionApiError,
  parseTeacherGradingInput,
  parseTeacherDashboardSummary,
} from "@/lib/assessments/types";

const validTeacherDashboardSummary = {
  assessments_total: 4,
  assessments_draft: 1,
  assessments_published: 2,
  assignments_total: 12,
  submissions_total: 9,
  recommendations_pending: 1,
  responses_needing_review: 2,
  parent_requests_pending: 1,
  grading_attention: [
    {
      assessment_id: 31,
      assessment_title: "Reading response",
      assessment_status: "CLOSED",
      responses_needing_review: 2,
    },
  ],
  active_assessments: [
    {
      assessment_id: 25,
      title: "Algebra check",
      subject: "Mathematics",
      grade_level: "Grade 8",
      assigned_students: 10,
      submitted_students: 7,
      responses_needing_review: 0,
    },
  ],
} as const;

const validLegacyTeacherDashboardSummary = {
  assessments_total: 4,
  assessments_draft: 1,
  assessments_published: 2,
  assignments_total: 12,
  submissions_total: 9,
  recommendations_pending: 1,
} as const;

describe("teacher dashboard summary parser", () => {
  it("accepts and preserves the exact legacy six-field response", () => {
    expect(
      parseTeacherDashboardSummary(validLegacyTeacherDashboardSummary),
    ).toEqual(validLegacyTeacherDashboardSummary);
  });

  it("accepts the complete strict ten-field response and empty previews", () => {
    expect(parseTeacherDashboardSummary(validTeacherDashboardSummary)).toEqual(
      validTeacherDashboardSummary,
    );
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        grading_attention: [],
        active_assessments: [],
      }),
    ).not.toBeNull();
  });

  it("rejects missing and unexpected top-level fields", () => {
    const missingField = Object.fromEntries(
      Object.entries(validTeacherDashboardSummary).filter(
        ([key]) => key !== "parent_requests_pending",
      ),
    );

    expect(parseTeacherDashboardSummary(missingField)).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        unexpected: 1,
      }),
    ).toBeNull();
  });

  it("rejects partial seven-, eight-, and nine-field contracts", () => {
    const expandedEntries = [
      ["responses_needing_review", 2],
      ["parent_requests_pending", 1],
      ["grading_attention", []],
    ] as const;

    for (let fieldCount = 1; fieldCount <= expandedEntries.length; fieldCount += 1) {
      expect(
        parseTeacherDashboardSummary({
          ...validLegacyTeacherDashboardSummary,
          ...Object.fromEntries(expandedEntries.slice(0, fieldCount)),
        }),
      ).toBeNull();
    }
  });

  it("rejects malformed legacy values and unexpected legacy fields", () => {
    expect(
      parseTeacherDashboardSummary({
        ...validLegacyTeacherDashboardSummary,
        submissions_total: Number.MAX_SAFE_INTEGER + 1,
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validLegacyTeacherDashboardSummary,
        unexpected: true,
      }),
    ).toBeNull();
  });

  it("rejects missing and unexpected nested fields", () => {
    const missingAttentionField = Object.fromEntries(
      Object.entries(validTeacherDashboardSummary.grading_attention[0]).filter(
        ([key]) => key !== "assessment_status",
      ),
    );
    const missingActiveField = Object.fromEntries(
      Object.entries(validTeacherDashboardSummary.active_assessments[0]).filter(
        ([key]) => key !== "subject",
      ),
    );

    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        grading_attention: [missingAttentionField],
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        grading_attention: [
          {
            ...validTeacherDashboardSummary.grading_attention[0],
            unexpected: true,
          },
        ],
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        active_assessments: [missingActiveField],
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        active_assessments: [
          {
            ...validTeacherDashboardSummary.active_assessments[0],
            unexpected: true,
          },
        ],
      }),
    ).toBeNull();
  });

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid top-level count %s",
    (invalidCount) => {
      expect(
        parseTeacherDashboardSummary({
          ...validTeacherDashboardSummary,
          responses_needing_review: invalidCount,
        }),
      ).toBeNull();
    },
  );

  it("rejects invalid nested counts and unsafe assessment ids", () => {
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        grading_attention: [
          {
            ...validTeacherDashboardSummary.grading_attention[0],
            responses_needing_review: -1,
          },
        ],
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        active_assessments: [
          {
            ...validTeacherDashboardSummary.active_assessments[0],
            assigned_students: Number.MAX_SAFE_INTEGER + 1,
          },
        ],
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        active_assessments: [
          {
            ...validTeacherDashboardSummary.active_assessments[0],
            assessment_id: Number.MAX_SAFE_INTEGER + 1,
          },
        ],
      }),
    ).toBeNull();
  });

  it.each([0, -1, 1.5])("rejects invalid assessment id %s", (assessmentId) => {
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        grading_attention: [
          {
            ...validTeacherDashboardSummary.grading_attention[0],
            assessment_id: assessmentId,
          },
        ],
      }),
    ).toBeNull();
  });

  it("rejects invalid assessment statuses", () => {
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        grading_attention: [
          {
            ...validTeacherDashboardSummary.grading_attention[0],
            assessment_status: "ARCHIVED",
          },
        ],
      }),
    ).toBeNull();
  });

  it("rejects malformed or excessive preview arrays", () => {
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        grading_attention: {},
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        active_assessments: [null],
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        active_assessments: Array.from(
          { length: 6 },
          (_, index) => ({
            ...validTeacherDashboardSummary.active_assessments[0],
            assessment_id: index + 1,
          }),
        ),
      }),
    ).toBeNull();
  });

  it("rejects duplicate assessment ids within either preview", () => {
    const duplicateAttention = validTeacherDashboardSummary.grading_attention[0];
    const duplicateActive = validTeacherDashboardSummary.active_assessments[0];
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        grading_attention: [duplicateAttention, duplicateAttention],
      }),
    ).toBeNull();
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        active_assessments: [duplicateActive, duplicateActive],
      }),
    ).toBeNull();
  });

  it("rejects submitted coverage greater than assigned learners", () => {
    expect(
      parseTeacherDashboardSummary({
        ...validTeacherDashboardSummary,
        active_assessments: [
          {
            ...validTeacherDashboardSummary.active_assessments[0],
            assigned_students: 4,
            submitted_students: 5,
          },
        ],
      }),
    ).toBeNull();
  });
});

describe("question type parsers", () => {
  const authoringQuestion = {
    id: 1,
    question_type: "TRUE_FALSE",
    prompt: "The statement is true.",
    position: 1,
    points: 1,
    explanation: "",
    accepted_answer_groups: [],
    rubric_criteria: [],
    choices: [
      { id: 2, text: "True", position: 1, is_correct: true },
      { id: 3, text: "False", position: 2, is_correct: false },
    ],
    skills: [{ id: 4, name: "Reasoning", is_active: true }],
  };

  it("accepts only the supported authoring and student question types", () => {
    expect(parseQuestionRecord(authoringQuestion)?.question_type).toBe("TRUE_FALSE");
    expect(
      parseQuestionRecord({ ...authoringQuestion, question_type: "MCQ" })
        ?.question_type,
    ).toBe("MCQ");
    expect(
      parseQuestionRecord({
        ...authoringQuestion,
        question_type: "ESSAY",
        choices: [],
        rubric_criteria: [
          {
            id: 5,
            position: 1,
            title: "Accuracy",
            description: "Explains the idea accurately.",
            max_points: 1,
          },
        ],
      })?.question_type,
    ).toBe("ESSAY");
    expect(
      parseStudentQuestionRecord({
        id: 1,
        question_type: "TRUE_FALSE",
        prompt: "The statement is true.",
        position: 1,
        points: 1,
        choices: [
          { id: 2, text: "True", position: 1 },
          { id: 3, text: "False", position: 2 },
        ],
        response_item_count: null,
      })?.question_type,
    ).toBe("TRUE_FALSE");
    expect(
      parseStudentQuestionRecord({
        id: 1,
        question_type: "ESSAY",
        prompt: "Explain your reasoning.",
        position: 1,
        points: 5,
        choices: [],
        response_item_count: 1,
      })?.question_type,
    ).toBe("ESSAY");
    expect(
      parseStudentQuestionRecord({
        id: 1,
        prompt: "Missing type",
        position: 1,
        points: 1,
        choices: [],
      }),
    ).toBeNull();
  });
});

describe("student draft wire parsers", () => {
  const answer = { question_id: 11, choice_id: 23 };
  const snapshot = {
    revision: 2,
    updated_at: "2026-09-28T08:30:00.123456Z",
    answers: [answer],
  };

  it("accepts empty, partial, and saved canonical snapshots", () => {
    expect(
      parseStudentDraftSnapshot({
        revision: 0,
        updated_at: null,
        answers: [],
      }),
    ).toEqual({ revision: 0, updated_at: null, answers: [] });
    expect(parseStudentDraftSnapshot(snapshot)).toEqual(snapshot);
    expect(
      parseStudentDraftSnapshot({
        ...snapshot,
        answers: [
          { question_id: 12, text_response: "  response  " },
          { question_id: 13, enumeration_response: ["one", "two"] },
        ],
      }),
    ).not.toBeNull();
    expect(parseStudentDraftWriteInput({ revision: 0, answers: [answer] })).toEqual(
      { revision: 0, answers: [answer] },
    );
  });

  it("rejects malformed snapshots and non-allowlisted response fields", () => {
    for (const value of [
      { ...snapshot, revision: -1 },
      { ...snapshot, revision: 1.5 },
      { ...snapshot, updated_at: "not-a-date" },
      { ...snapshot, answers: [{ question_id: true, choice_id: 23 }] },
      { ...snapshot, answers: [{ question_id: 11, choice_id: 0 }] },
      {
        ...snapshot,
        answers: [{ question_id: 11, choice_id: 23, text_response: "unsafe" }],
      },
      { ...snapshot, answers: [{ question_id: 11, enumeration_response: "one" }] },
      { ...snapshot, score: 100 },
      {
        ...snapshot,
        answers: [{ ...answer, is_correct: true }],
      },
    ]) {
      expect(parseStudentDraftSnapshot(value)).toBeNull();
    }
  });

  it("strictly validates PUT identifiers, revision, shape, and size", () => {
    for (const value of [
      {},
      { revision: 0 },
      { answers: [] },
      { revision: true, answers: [] },
      { revision: 0, answers: "invalid" },
      { revision: 0, answers: [{ question_id: 1.5, choice_id: 2 }] },
      { revision: 0, answers: [{ question_id: 1, choice_id: false }] },
      { revision: 0, answers: [answer], extra: true },
      { revision: 0, answers: Array.from({ length: 201 }, () => answer) },
    ]) {
      expect(parseStudentDraftWriteInput(value)).toBeNull();
    }
    expect(
      parseStudentDraftWriteInput({
        revision: 0,
        answers: Array.from({ length: 200 }, (_, index) => ({
          question_id: index + 1,
          choice_id: index + 201,
        })),
      })?.answers,
    ).toHaveLength(200);
  });

  it("accepts only fixed draft errors at their approved statuses", () => {
    const malformed = {
      code: "draft.malformed_answer",
      detail: "Each draft answer must name a question and its selected choice.",
    };
    const conflict = {
      code: "draft.version_conflict",
      detail: "This draft has changed. Reload it before saving again.",
    };
    const scheduled = {
      code: "assignment.not_open",
      detail: "This assessment is not available yet.",
    };
    const relationship = {
      code: "draft.unknown_questions",
      detail: "Some draft answers do not belong to this assessment.",
      question_ids: [11],
    };

    expect(parseStudentDraftApiError(malformed, 400)).toEqual(malformed);
    expect(parseStudentDraftApiError(conflict, 409)).toEqual(conflict);
    expect(parseStudentDraftApiError(scheduled, 403)).toEqual(scheduled);
    expect(parseStudentDraftApiError(relationship, 400)).toEqual(relationship);
    expect(parseStudentDraftApiError(conflict, 400)).toBeNull();
    expect(parseStudentDraftApiError({ ...malformed, detail: "private" }, 400)).toBeNull();
    expect(parseStudentDraftApiError({ ...scheduled, token: "unsafe" }, 403)).toBeNull();
    expect(
      parseStudentDraftApiError(
        { ...malformed, question_ids: [11] },
        400,
      ),
    ).toBeNull();
  });
});

describe("official Teacher result parsers", () => {
  const listItem = {
    assignment_id: 3,
    submission_id: 9,
    assessment_id: 4,
    assessment_title: "Fractions",
    student_id: 7,
    student_username: "learner",
    student_first_name: "Lee",
    student_last_name: "Student",
    status: "SCORED",
    submitted_at: "2026-10-03T08:00:00Z",
    earned_points: 4,
    total_points: 5,
    percentage: 80,
    attempt_number: 2,
    is_official: true,
    grading_pending: false,
  } as const;

  it("strictly parses attempt identity and official state", () => {
    expect(parseTeacherResultListItem(listItem)).toEqual(listItem);
    expect(parseTeacherResultListItem({ ...listItem, attempt_number: 3 })).toBeNull();
    expect(parseTeacherResultListItem({ ...listItem, is_official: "yes" })).toBeNull();
    expect(parseTeacherResultListItem({ ...listItem, extra: true })).toBeNull();
  });

  it("requires the same official fields on exact result detail", () => {
    const detail = {
      ...listItem,
      id: 9,
      skill_breakdown: [],
      pending_answers: [],
      graded_essays: [],
    };
    const { submission_id: _submissionId, ...wireDetail } = detail;
    expect(_submissionId).toBe(9);
    expect(parseTeacherResultDetail(wireDetail)).toEqual(wireDetail);
    expect(parseTeacherResultDetail({ ...wireDetail, attempt_number: 0 })).toBeNull();
    expect(parseTeacherResultDetail({ ...wireDetail, answer_key: true })).toBeNull();
  });

  it("strictly distinguishes pending grading from a final zero", () => {
    const pending = {
      ...listItem,
      status: "SUBMITTED",
      earned_points: 0,
      percentage: null,
      is_official: false,
      grading_pending: true,
    } as const;
    expect(parseTeacherResultListItem(pending)).toEqual(pending);
    expect(
      parseTeacherResultListItem({ ...pending, percentage: 0 }),
    ).toBeNull();

    const { submission_id: _submissionId, ...pendingDetail } = {
      ...pending,
      id: 9,
      skill_breakdown: [],
      graded_essays: [],
      pending_answers: [
        {
          id: 21,
          question_id: 31,
          question_prompt: "Explain.",
          question_type: "SHORT_ANSWER",
          question_points: 2,
          text_response: "Student response",
          enumeration_response: null,
          accepted_answer_groups: [
            {
              id: 41,
              position: 1,
              alternatives: [{ id: 51, text: "Expected response" }],
            },
          ],
          rubric_criteria: [],
          teacher_feedback: "",
        },
      ],
    };
    expect(_submissionId).toBe(9);
    expect(parseTeacherResultDetail(pendingDetail)).toEqual(pendingDetail);
    expect(
      parseTeacherResultDetail({
        ...pendingDetail,
        pending_answers: [{ ...pendingDetail.pending_answers[0], answer_key: "secret" }],
      }),
    ).toBeNull();
  });

  it("strictly parses finalized Essay scoring and prevents malformed readback", () => {
    const essay = {
      id: 44,
      question_id: 12,
      question_prompt: "Explain the water cycle.",
      question_points: 5,
      text_response: "Water evaporates and condenses.",
      points_awarded: 3,
      teacher_feedback: "Add a little more detail.",
      reviewed_at: "2026-10-10T10:00:00Z",
      rubric_scores: [
        { criterion_id: 91, position: 1, title: "Accuracy", description: "Correct science", max_points: 3, points_awarded: 2 },
        { criterion_id: 92, position: 2, title: "Clarity", description: "Clear writing", max_points: 2, points_awarded: 1 },
      ],
    };
    const { submission_id: _unused, ...result } = {
      ...listItem,
      id: 9,
      earned_points: 3,
      percentage: 60,
      skill_breakdown: [],
      pending_answers: [],
      graded_essays: [essay],
    };
    expect(_unused).toBe(9);
    expect(parseTeacherResultDetail(result)).toEqual(result);
    expect(parseTeacherResultDetail({ ...result, graded_essays: undefined })).toBeNull();
    expect(parseTeacherResultDetail({ ...result, graded_essays: [{ ...essay, extra: "private" }] })).toBeNull();
    expect(parseTeacherResultDetail({ ...result, graded_essays: [{ ...essay, points_awarded: 5 }] })).toBeNull();
    expect(parseTeacherResultDetail({ ...result, graded_essays: [{ ...essay, rubric_scores: [{ ...essay.rubric_scores[0], points_awarded: 4 }, essay.rubric_scores[1]] }] })).toBeNull();
    expect(parseTeacherResultDetail({ ...result, graded_essays: [{ ...essay, rubric_scores: [essay.rubric_scores[0], essay.rubric_scores[0]] }] })).toBeNull();
    expect(parseTeacherResultDetail({ ...result, graded_essays: [{ ...essay, reviewed_at: null }] })).toBeNull();
  });

  it("accepts only the exact grading conflict contract", () => {
    const conflict = {
      code: "grading.invalid_transition",
      detail: "This answer is no longer awaiting teacher review.",
    } as const;
    expect(parseGradingApiError(conflict, 409)).toEqual(conflict);
    expect(parseGradingApiError(conflict, 400)).toBeNull();
    expect(parseGradingApiError({ ...conflict, detail: "private" }, 409)).toBeNull();
    expect(parseGradingApiError({ ...conflict, extra: true }, 409)).toBeNull();
  });

  it("strictly parses bounded Essay grading suggestions and fixed errors", () => {
    const suggestion = {
      criterion_suggestions: [
        { criterion_id: 91, points_awarded: 2, justification: "Mostly accurate." },
        { criterion_id: 92, points_awarded: 1, justification: "Clear response." },
      ],
      overall_feedback: "Add one more supporting detail.",
      suggested_total: 3,
    };
    expect(parseEssayGradingSuggestion(suggestion)).toEqual(suggestion);
    for (const malformed of [
      { ...suggestion, suggested_total: 4 },
      { ...suggestion, private: true },
      { ...suggestion, criterion_suggestions: [suggestion.criterion_suggestions[0], suggestion.criterion_suggestions[0]] },
      { ...suggestion, criterion_suggestions: [{ ...suggestion.criterion_suggestions[0], points_awarded: true }] },
      { ...suggestion, criterion_suggestions: [{ ...suggestion.criterion_suggestions[0], justification: "" }] },
    ]) {
      expect(parseEssayGradingSuggestion(malformed)).toBeNull();
    }

    const unavailable = {
      code: "essay_grading.ai_unavailable",
      detail: "AI grading suggestions are temporarily unavailable. Grade this Essay manually.",
    } as const;
    const invalid = {
      code: "essay_grading.ai_invalid_response",
      detail: "AI returned an invalid grading suggestion. Grade this Essay manually.",
    } as const;
    expect(parseEssayGradingSuggestionApiError(unavailable, 503)).toEqual(unavailable);
    expect(parseEssayGradingSuggestionApiError(invalid, 502)).toEqual(invalid);
    expect(parseEssayGradingSuggestionApiError(unavailable, 502)).toBeNull();
    expect(parseEssayGradingSuggestionApiError({ ...invalid, detail: "private" }, 502)).toBeNull();
  });

  it("strictly parses binary and complete rubric grading inputs", () => {
    expect(parseTeacherGradingInput({ decision: "accept" })).toEqual({
      decision: "accept",
    });
    expect(
      parseTeacherGradingInput({
        rubric_scores: [
          { criterion_id: 91, points_awarded: 2 },
          { criterion_id: 92, points_awarded: 0 },
        ],
        feedback: "Needs more supporting detail.",
      }),
    ).toEqual({
      rubric_scores: [
        { criterion_id: 91, points_awarded: 2 },
        { criterion_id: 92, points_awarded: 0 },
      ],
      feedback: "Needs more supporting detail.",
    });
    expect(
      parseTeacherGradingInput({ rubric_scores: [], feedback: "" }),
    ).toBeNull();
    expect(
      parseTeacherGradingInput({
        rubric_scores: [
          { criterion_id: 91, points_awarded: 1 },
          { criterion_id: 91, points_awarded: 1 },
        ],
        feedback: "",
      }),
    ).toBeNull();
    expect(
      parseTeacherGradingInput({ decision: "accept", feedback: "Teacher feedback" }),
    ).toEqual({ decision: "accept", feedback: "Teacher feedback" });
    expect(parseTeacherGradingInput({ decision: "accept", feedback: 42 })).toBeNull();
    expect(parseTeacherGradingInput({ decision: "accept", feedback: "x".repeat(5001) })).toBeNull();
  });
});

const baseAssessment = {
  id: 1,
  created_by: 2,
  title: "Assessment",
  description: "Description",
  instructions: "Instructions",
  subject: "English",
  grade_level: "Grade 7",
  status: "DRAFT",
  duration_minutes: 30,
  randomize_delivery_order: false,
  result_release_mode: "IMMEDIATE",
  results_released_at: null,
  total_points: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  questions: [],
};

const offering = {
  id: 17,
  is_active: true,
  framework: { id: 1, code: "QA-FW", name: "QA Framework" },
  grade_level: { id: 3, name: "Grade 7" },
  subject: { id: 2, name: "English" },
  course_type: "CORE",
  track: null,
  cluster: "",
};

describe("parseAssessmentDetail curriculum context", () => {
  it("requires an exact randomization boolean", () => {
    expect(
      parseAssessmentDetail({
        ...baseAssessment,
        curriculum_subject: offering,
        randomize_delivery_order: false,
      })?.randomize_delivery_order,
    ).toBe(false);
    expect(
      parseAssessmentDetail({
        ...baseAssessment,
        curriculum_subject: offering,
        randomize_delivery_order: true,
      })?.randomize_delivery_order,
    ).toBe(true);
    expect(
      parseAssessmentDetail({
        ...baseAssessment,
        curriculum_subject: offering,
        randomize_delivery_order: "true",
      }),
    ).toBeNull();
    const missing = { ...baseAssessment };
    Reflect.deleteProperty(missing, "randomize_delivery_order");
    expect(parseAssessmentDetail({ ...missing, curriculum_subject: offering })).toBeNull();
  });

  it("accepts an active nested offering", () => {
    const result = parseAssessmentDetail({
      ...baseAssessment,
      curriculum_subject: offering,
    });

    expect(result?.curriculum_subject).toEqual(offering);
  });

  it("accepts a retained inactive offering", () => {
    const result = parseAssessmentDetail({
      ...baseAssessment,
      curriculum_subject: { ...offering, is_active: false },
    });

    expect(result?.curriculum_subject?.is_active).toBe(false);
  });

  it("accepts a legacy null context", () => {
    const result = parseAssessmentDetail({
      ...baseAssessment,
      curriculum_subject: null,
    });

    expect(result?.curriculum_subject).toBeNull();
    expect(result?.subject).toBe("English");
  });

  it("rejects malformed non-null offering data", () => {
    const result = parseAssessmentDetail({
      ...baseAssessment,
      curriculum_subject: { ...offering, framework: { id: 0 } },
    });

    expect(result).toBeNull();
  });
});

describe("assessment lifecycle parsers", () => {
  const managedAssessment = {
    id: 7,
    title: "Lifecycle assessment",
    subject: "Science",
    grade_level: "Grade 8",
    duration_minutes: 20,
    randomize_delivery_order: false,
    result_release_mode: "IMMEDIATE",
    results_released_at: null,
    question_count: 2,
    total_points: 10,
    created_at: "2026-09-20T00:00:00Z",
    updated_at: "2026-09-21T00:00:00Z",
  };

  it.each(["DRAFT", "PUBLISHED", "CLOSED", "ARCHIVED"] as const)(
    "accepts managed status %s",
    (status) => {
      expect(parseManagedAssessmentList([{ ...managedAssessment, status }]))
        .toEqual([{ ...managedAssessment, status }]);
    },
  );

  it.each(["FOR_REVIEW", "APPROVED"] as const)(
    "rejects unmanaged status %s",
    (status) => {
      expect(parseManagedAssessmentList([{ ...managedAssessment, status }])).toBeNull();
    },
  );

  it("accepts only the exact closed lifecycle result", () => {
    expect(parseAssessmentLifecycleResult({ id: 12, status: "CLOSED" })).toEqual({
      id: 12,
      status: "CLOSED",
    });
    expect(parseAssessmentLifecycleResult({ id: 12, status: "PUBLISHED" })).toBeNull();
    expect(
      parseAssessmentLifecycleResult({ id: 12, status: "CLOSED", extra: true }),
    ).toBeNull();
  });

  it("accepts only the fixed invalid-transition conflict", () => {
    const error = {
      code: "assessment.invalid_transition",
      detail: "This assessment cannot be closed from its current status.",
    } as const;
    expect(parseAssessmentLifecycleApiError(error)).toEqual(error);
    expect(parseAssessmentLifecycleApiError({ ...error, detail: "raw error" })).toBeNull();
    expect(parseAssessmentLifecycleApiError({ ...error, token: "unsafe" })).toBeNull();
  });

  it("accepts only the exact archived lifecycle result and conflict", () => {
    expect(parseAssessmentArchiveResult({ id: 12, status: "ARCHIVED" })).toEqual({ id: 12, status: "ARCHIVED" });
    expect(parseAssessmentArchiveResult({ id: 12, status: "CLOSED" })).toBeNull();
    const error = { code: "assessment.invalid_transition", detail: "This assessment cannot be archived from its current status." } as const;
    expect(parseAssessmentArchiveApiError(error)).toEqual(error);
    expect(parseAssessmentArchiveApiError({ ...error, extra: true })).toBeNull();
  });

  it("strictly parses result release responses and archive release conflicts", () => {
    const released = {
      id: 12,
      status: "CLOSED",
      result_release_mode: "MANUAL",
      results_released_at: "2026-10-02T10:00:00Z",
    } as const;
    const releaseConflict = {
      code: "assessment.result_release_invalid_transition",
      detail: "Results can be released only for a closed assessment configured for manual release.",
    } as const;
    const archiveConflict = {
      code: "assessment.results_unreleased",
      detail: "Release results before archiving this assessment.",
    } as const;
    expect(parseAssessmentResultReleaseResult(released)).toEqual(released);
    expect(parseAssessmentResultReleaseResult({ ...released, status: "PUBLISHED" })).toBeNull();
    expect(parseAssessmentResultReleaseResult({ ...released, extra: true })).toBeNull();
    expect(parseAssessmentResultReleaseApiError(releaseConflict)).toEqual(releaseConflict);
    expect(parseAssessmentResultReleaseApiError({ ...releaseConflict, detail: "private" })).toBeNull();
    expect(parseAssessmentArchiveApiError(archiveConflict)).toEqual(archiveConflict);
  });

  it("requires lifecycle status in student list and detail contracts", () => {
    expect(
      parseStudentAssignmentListItem({
        id: 3,
        assessment_id: 8,
        assessment_title: "Quiz",
        assessment_status: "CLOSED",
        available_from: null,
        due_at: null,
        assigned_at: "2026-09-21T00:00:00Z",
        is_submitted: false,
        submitted_at: null,
        result_available: false,
      })?.assessment_status,
    ).toBe("CLOSED");
    expect(
      parseStudentAssignmentListItem({
        id: 3,
        assessment_id: 8,
        assessment_title: "Quiz",
        available_from: null,
        due_at: null,
        assigned_at: "2026-09-21T00:00:00Z",
        is_submitted: false,
        submitted_at: null,
        result_available: false,
      }),
    ).toBeNull();

    expect(
      parseStudentAssessmentDetail({
        id: 8,
        title: "Quiz",
        description: "",
        instructions: "",
        status: "CLOSED",
        duration_minutes: null,
        total_points: 0,
        questions: [],
      })?.status,
    ).toBe("CLOSED");
  });
});

describe("assignment scheduling parsers", () => {
  const studentAssignment = {
    id: 3,
    assessment_id: 8,
    assessment_title: "Quiz",
    assessment_status: "PUBLISHED",
    available_from: null,
    due_at: null,
    assigned_at: "2026-09-21T00:00:00Z",
    is_submitted: false,
    submitted_at: null,
    result_available: false,
  };
  const teacherAssignment = {
    id: 3,
    student_id: 12,
    student_username: "learner",
    student_first_name: "Learn",
    student_last_name: "Er",
    available_from: null,
    due_at: null,
    assigned_at: "2026-09-21T00:00:00Z",
    is_submitted: false,
    has_submission_history: false,
    current_attempt_number: 1,
    current_attempt_status: "READY",
    can_grant_retake: false,
  };

  it("accepts unscheduled and valid nullable scheduling metadata", () => {
    expect(parseStudentAssignmentListItem(studentAssignment)).toEqual(
      studentAssignment,
    );
    expect(parseTeacherAssignmentListItem(teacherAssignment)).toEqual(
      teacherAssignment,
    );

    const scheduled = {
      available_from: "2026-09-26T09:00:00+08:00",
      due_at: "2026-09-27T09:00:00Z",
    };
    expect(
      parseStudentAssignmentListItem({ ...studentAssignment, ...scheduled }),
    ).toEqual({ ...studentAssignment, ...scheduled });
    expect(
      parseTeacherAssignmentListItem({ ...teacherAssignment, ...scheduled }),
    ).toEqual({ ...teacherAssignment, ...scheduled });
  });

  it.each([
    ["missing field", undefined],
    ["naive datetime", "2026-09-26T09:00:00"],
    ["impossible date", "2026-02-30T09:00:00Z"],
    ["wrong type", 17],
  ])("rejects malformed scheduling metadata: %s", (_label, availableFrom) => {
    expect(
      parseStudentAssignmentListItem({
        ...studentAssignment,
        available_from: availableFrom,
      }),
    ).toBeNull();
    expect(
      parseTeacherAssignmentListItem({
        ...teacherAssignment,
        due_at: availableFrom,
      }),
    ).toBeNull();
  });

  it("rejects scheduling metadata whose opening is not before its deadline", () => {
    for (const availableFrom of [
      "2026-09-27T09:00:00Z",
      "2026-09-28T09:00:00Z",
    ]) {
      expect(
        parseStudentAssignmentListItem({
          ...studentAssignment,
          available_from: availableFrom,
          due_at: "2026-09-27T09:00:00Z",
        }),
      ).toBeNull();
      expect(
        parseTeacherAssignmentListItem({
          ...teacherAssignment,
          available_from: availableFrom,
          due_at: "2026-09-27T09:00:00Z",
        }),
      ).toBeNull();
    }
  });

  it("accepts only the two exact scheduling errors", () => {
    const notOpen = {
      code: "assignment.not_open",
      detail: "This assessment is not available yet.",
    };
    const expired = {
      code: "assignment.deadline_passed",
      detail: "The deadline for this assessment has passed.",
    };
    expect(parseAssignmentSchedulingApiError(notOpen)).toEqual(notOpen);
    expect(parseAssignmentSchedulingApiError(expired)).toEqual(expired);
    expect(
      parseAssignmentSchedulingApiError({ ...notOpen, detail: "private" }),
    ).toBeNull();
    expect(
      parseAssignmentSchedulingApiError({ ...notOpen, token: "unsafe" }),
    ).toBeNull();
    expect(
      parseAssignmentSchedulingApiError({
        code: "permission.denied",
        detail: "private",
      }),
    ).toBeNull();
  });

  it("keeps scheduling and duplicate-submit passthrough status-specific", () => {
    const notOpen = {
      code: "assignment.not_open",
      detail: "This assessment is not available yet.",
    };
    const duplicate = {
      code: "submission.already_submitted",
      detail: "This assessment has already been submitted.",
    };
    expect(parseStudentSubmitPassthroughError(notOpen, 403)).toEqual(notOpen);
    expect(parseStudentSubmitPassthroughError(duplicate, 409)).toEqual(
      duplicate,
    );
    expect(parseStudentSubmitPassthroughError(duplicate, 403)).toBeNull();
    expect(parseStudentSubmitPassthroughError(notOpen, 409)).toBeNull();
  });

  it("accepts only complete, timezone-aware timing snapshots", () => {
    const active = {
      status: "ACTIVE",
      availability_code: null,
      available_from: null,
      due_at: "2026-10-01T09:00:00Z",
      started_at: "2026-10-01T08:00:00Z",
      expires_at: "2026-10-01T08:20:00Z",
      effective_cutoff: "2026-10-01T08:20:00Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    expect(parseStudentAssessmentTiming(active)).toEqual(active);
    const pre_start = { title: "Stored title", question_count: 3, total_points: 9, duration_minutes: 20,
      attempts_allowed: 2, instructions: "Stored instructions", track_focus_changes: true };
    const ready = { ...active, status: "NOT_STARTED", started_at: null, expires_at: null, pre_start };
    expect(parseStudentAssessmentTiming(ready)).toEqual(ready);
    expect(parseStudentAssessmentTiming({ ...ready, pre_start: { ...pre_start, questions: [] } })).toBeNull();
    expect(parseStudentAssessmentTiming({ ...ready, pre_start: { ...pre_start, attempts_allowed: 0 } })).toBeNull();
    expect(parseStudentAssessmentTiming({ ...active, pre_start })).toBeNull();
    expect(parseStudentAssessmentTiming({ ...active, status: "PAUSED" })).toBeNull();
    expect(parseStudentAssessmentTiming({ ...active, server_now: "2026-10-01T08:00:00" })).toBeNull();
    expect(parseStudentAssessmentTiming({ ...active, private: true })).toBeNull();
  });

  it("accepts an untimed assignment deadline without treating it as a timed attempt", () => {
    const untimedWithDeadline = {
      status: "UNTIMED",
      availability_code: null,
      available_from: null,
      due_at: "2026-10-01T09:00:00Z",
      started_at: null,
      expires_at: null,
      effective_cutoff: "2026-10-01T09:00:00Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    expect(parseStudentAssessmentTiming(untimedWithDeadline)).toEqual(untimedWithDeadline);
  });

  it("allows only fixed timer gate and Start errors at their exact status", () => {
    const notStarted = {
      code: "assignment.not_started",
      detail: "Start this assessment before answering.",
    };
    const expired = {
      code: "assignment.expired",
      detail: "The time limit for this assessment has expired.",
    };
    const notTimed = {
      code: "assignment.not_timed",
      detail: "This assessment does not require a timed start.",
    };
    expect(parseAssignmentTimerGateApiError(notStarted)).toEqual(notStarted);
    expect(parseStudentSubmitPassthroughError(expired, 403)).toEqual(expired);
    expect(parseStudentAssessmentStartApiError(notTimed, 400)).toEqual(notTimed);
    expect(parseStudentAssessmentStartApiError(notTimed, 403)).toBeNull();
    expect(parseAssignmentTimerGateApiError({ ...expired, detail: "private" })).toBeNull();
  });
});

describe("retake grant wire parsers", () => {
  const granted = {
    id: 91,
    assignment_id: 21,
    attempt_number: 2,
    status: "READY",
    granted_at: "2026-10-03T08:00:00Z",
  };

  it("accepts only the exact Attempt 2 success contract", () => {
    expect(parseRetakeGrantRecord(granted)).toEqual(granted);
    expect(parseRetakeGrantRecord({ ...granted, attempt_number: 3 })).toBeNull();
    expect(parseRetakeGrantRecord({ ...granted, status: "ACTIVE" })).toBeNull();
    expect(parseRetakeGrantRecord({ ...granted, private: true })).toBeNull();
  });

  it("accepts only the exact retake conflict contract", () => {
    const conflict = {
      code: "assignment.retake_invalid_transition",
      detail:
        "A retake can be granted only for a published assessment after the current attempt is completed or expired.",
    };
    expect(parseRetakeGrantApiError(conflict)).toEqual(conflict);
    expect(parseRetakeGrantApiError({ ...conflict, detail: "private" })).toBeNull();
    expect(parseRetakeGrantApiError({ ...conflict, extra: true })).toBeNull();
  });
});

describe("student result release parsers", () => {
  const scored = {
    id: 1,
    assignment_id: 3,
    assessment_id: 8,
    assessment_title: "Quiz",
    status: "SCORED",
    submitted_at: "2026-10-02T10:00:00Z",
    earned_points: 4,
    total_points: 5,
    percentage: 80,
    skill_breakdown: [],
    graded_essays: [],
  } as const;
  const withheld = {
    assignment_id: 3,
    submitted_at: "2026-10-02T10:00:00Z",
    result_available: false,
    grading_pending: false,
  } as const;

  it("accepts only scored results or the strict withheld receipt", () => {
    expect(parseStudentSubmissionResponse(scored)).toEqual(scored);
    expect(parseStudentSubmissionResponse(withheld)).toEqual(withheld);
    expect(parseStudentSubmissionResponse({ ...withheld, earned_points: 4 })).toBeNull();
    expect(parseStudentSubmissionResponse({ ...withheld, result_available: true })).toBeNull();
  });

  it("strictly parses finalized Essay grading without accepting private fields", () => {
    const essay = {
      id: 44,
      question_id: 12,
      question_prompt: "Explain the water cycle.",
      question_points: 5,
      text_response: "Water evaporates and condenses.",
      points_awarded: 3,
      teacher_feedback: "Add a little more detail.",
      reviewed_at: "2026-10-10T10:00:00Z",
      rubric_scores: [
        {
          criterion_id: 91,
          position: 1,
          title: "Accuracy",
          description: "Correct science",
          max_points: 3,
          points_awarded: 2,
        },
        {
          criterion_id: 92,
          position: 2,
          title: "Clarity",
          description: "Clear writing",
          max_points: 2,
          points_awarded: 1,
        },
      ],
    };
    const result = { ...scored, earned_points: 3, percentage: 60, graded_essays: [essay] };

    expect(parseStudentSubmissionResponse(result)).toEqual(result);
    expect(parseStudentSubmissionResponse({ ...result, graded_essays: undefined })).toBeNull();
    expect(
      parseStudentSubmissionResponse({
        ...result,
        graded_essays: [{ ...essay, ai_suggestion: "private" }],
      }),
    ).toBeNull();
  });

  it("only recognizes safe not-submitted and withheld-result errors", () => {
    const withheldError = {
      code: "result.not_released",
      detail: "Your result has been submitted and is awaiting teacher release.",
    } as const;
    expect(parseStudentResultPassthroughError(withheldError, 409)).toEqual(withheldError);
    expect(parseStudentResultPassthroughError(withheldError, 404)).toBeNull();
    expect(parseStudentResultPassthroughError({ ...withheldError, token: "unsafe" }, 409)).toBeNull();
  });
});
