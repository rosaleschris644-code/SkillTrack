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
  parseAssignmentSchedulingApiError,
  parseStudentSubmitPassthroughError,
  parseTeacherAssignmentListItem,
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
        available_from: null,
        due_at: null,
        assigned_at: "2026-09-21T00:00:00Z",
        is_submitted: false,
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
});
