import { describe, expect, it } from "vitest";

import {
  parseAssessmentDetail,
  parseAssessmentLifecycleApiError,
  parseAssessmentLifecycleResult,
  parseAssessmentArchiveApiError,
  parseAssessmentArchiveResult,
  parseManagedAssessmentList,
  parseStudentAssessmentDetail,
  parseStudentAssignmentListItem,
} from "@/lib/assessments/types";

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

  it("requires lifecycle status in student list and detail contracts", () => {
    expect(
      parseStudentAssignmentListItem({
        id: 3,
        assessment_id: 8,
        assessment_title: "Quiz",
        assessment_status: "CLOSED",
        assigned_at: "2026-09-21T00:00:00Z",
        is_submitted: false,
      })?.assessment_status,
    ).toBe("CLOSED");
    expect(
      parseStudentAssignmentListItem({
        id: 3,
        assessment_id: 8,
        assessment_title: "Quiz",
        assigned_at: "2026-09-21T00:00:00Z",
        is_submitted: false,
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
