import { describe, expect, it } from "vitest";

import {
  parseApprovedParentReport,
  parseLinkedStudentList,
  parseParentPortalApiError,
  parseParentReportRequestDetail,
  parseParentReportRequestSummary,
  parseReportableSubmission,
  parseTeacherParentReportRequest,
  parseUserIdentity,
} from "@/lib/parent-portal/types";

const VALID_USER = {
  id: 1,
  username: "parent.user",
  first_name: "Pat",
  last_name: "Parent",
};

const VALID_STUDENT = {
  id: 2,
  username: "student.user",
  first_name: "Sam",
  last_name: "Student",
};

const VALID_RECOMMENDATION = {
  content: {
    summary: "Solid performance overall.",
    strengths: ["Addition"],
    focus_areas: ["Subtraction"],
    recommended_actions: ["Practice subtraction word problems."],
  },
  is_teacher_revised: true,
};

const VALID_SKILL_BREAKDOWN_ENTRY = {
  skill_id: 5,
  skill_name: "Addition",
  earned: 1,
  possible: 1,
  percentage: 100,
  level: "Proficient",
};

describe("parseUserIdentity", () => {
  it("parses a valid identity", () => {
    expect(parseUserIdentity(VALID_USER)).toEqual(VALID_USER);
  });

  it("rejects a missing username", () => {
    expect(parseUserIdentity({ ...VALID_USER, username: "" })).toBeNull();
  });

  it("rejects a non-object value", () => {
    expect(parseUserIdentity("not-an-object")).toBeNull();
  });

  it("rejects a non-positive id", () => {
    expect(parseUserIdentity({ ...VALID_USER, id: 0 })).toBeNull();
  });
});

describe("parseLinkedStudentList", () => {
  it("parses a valid list", () => {
    expect(parseLinkedStudentList([VALID_STUDENT])).toEqual([VALID_STUDENT]);
  });

  it("rejects a list containing an invalid item", () => {
    expect(parseLinkedStudentList([VALID_STUDENT, { id: "bad" }])).toBeNull();
  });

  it("rejects a non-array value", () => {
    expect(parseLinkedStudentList({})).toBeNull();
  });
});

describe("parseReportableSubmission", () => {
  const valid = {
    id: 10,
    assignment_id: 20,
    assessment_id: 30,
    assessment_title: "Fractions Quiz",
    student: VALID_STUDENT,
    submitted_at: "2026-01-01T00:00:00Z",
    request_id: null,
    request_status: null,
  };

  it("parses a corrected result with no protected score fields", () => {
    expect(parseReportableSubmission(valid)).toEqual(valid);
  });

  it("accepts a legacy scored response but strips every protected score field", () => {
    const parsed = parseReportableSubmission({
      ...valid,
      earned_points: 8,
      total_points: 10,
      percentage: 80,
    });

    expect(parsed).toEqual(valid);
    expect(parsed).not.toHaveProperty("earned_points");
    expect(parsed).not.toHaveProperty("total_points");
    expect(parsed).not.toHaveProperty("percentage");
  });

  it("parses a result with an attached request status", () => {
    const withRequest = { ...valid, request_id: 5, request_status: "PENDING" };
    expect(parseReportableSubmission(withRequest)).toEqual(withRequest);
  });

  it("rejects an invalid request_status value", () => {
    expect(
      parseReportableSubmission({ ...valid, request_status: "UNKNOWN" }),
    ).toBeNull();
  });

  it("rejects a malformed nested student", () => {
    expect(
      parseReportableSubmission({ ...valid, student: { id: 1 } }),
    ).toBeNull();
  });

  it("rejects a missing assessment_title", () => {
    const withoutTitle: Record<string, unknown> = { ...valid };
    delete withoutTitle.assessment_title;
    expect(parseReportableSubmission(withoutTitle)).toBeNull();
  });
});

describe("parseParentReportRequestSummary", () => {
  const valid = {
    id: 1,
    status: "PENDING",
    submission_id: 10,
    assessment_id: 20,
    assessment_title: "Fractions Quiz",
    submitted_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-02T00:00:00Z",
    reviewed_at: null,
  };

  it("parses a valid pending summary", () => {
    expect(parseParentReportRequestSummary(valid)).toEqual(valid);
  });

  it("rejects an invalid status", () => {
    expect(
      parseParentReportRequestSummary({ ...valid, status: "UNKNOWN" }),
    ).toBeNull();
  });

  it("rejects a malformed payload", () => {
    expect(parseParentReportRequestSummary(null)).toBeNull();
  });
});

describe("parseApprovedParentReport", () => {
  const valid = {
    learner: VALID_STUDENT,
    assessment_title: "Fractions Quiz",
    submitted_at: "2026-01-01T00:00:00Z",
    earned_points: 8,
    total_points: 10,
    percentage: 80,
    skill_breakdown: [VALID_SKILL_BREAKDOWN_ENTRY],
    recommendation: null,
  };

  it("parses a report with no recommendation", () => {
    expect(parseApprovedParentReport(valid)).toEqual(valid);
  });

  it("parses a report with an approved recommendation, reusing the shared recommendation parser", () => {
    const withRecommendation = {
      ...valid,
      recommendation: VALID_RECOMMENDATION,
    };
    expect(parseApprovedParentReport(withRecommendation)).toEqual(
      withRecommendation,
    );
  });

  it("rejects a malformed recommendation", () => {
    expect(
      parseApprovedParentReport({
        ...valid,
        recommendation: { content: {} },
      }),
    ).toBeNull();
  });

  it("rejects a malformed skill_breakdown entry", () => {
    expect(
      parseApprovedParentReport({
        ...valid,
        skill_breakdown: [{ skill_id: "bad" }],
      }),
    ).toBeNull();
  });
});

describe("parseParentReportRequestDetail", () => {
  const pendingSummary = {
    id: 1,
    status: "PENDING",
    submission_id: 10,
    assessment_id: 20,
    assessment_title: "Fractions Quiz",
    submitted_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-02T00:00:00Z",
    reviewed_at: null,
  };

  const approvedReport = {
    learner: VALID_STUDENT,
    assessment_title: "Fractions Quiz",
    submitted_at: "2026-01-01T00:00:00Z",
    earned_points: 8,
    total_points: 10,
    percentage: 80,
    skill_breakdown: [],
    recommendation: null,
  };

  it("parses a PENDING detail with a null report", () => {
    const value = { ...pendingSummary, report: null };
    expect(parseParentReportRequestDetail(value)).toEqual(value);
  });

  it("rejects a PENDING detail carrying a non-null report", () => {
    const value = { ...pendingSummary, report: approvedReport };
    expect(parseParentReportRequestDetail(value)).toBeNull();
  });

  it("rejects an APPROVED detail carrying a null report", () => {
    const value = {
      ...pendingSummary,
      status: "APPROVED",
      reviewed_at: "2026-01-03T00:00:00Z",
      report: null,
    };
    expect(parseParentReportRequestDetail(value)).toBeNull();
  });

  it("parses an APPROVED detail with a full report", () => {
    const value = {
      ...pendingSummary,
      status: "APPROVED",
      reviewed_at: "2026-01-03T00:00:00Z",
      report: approvedReport,
    };
    expect(parseParentReportRequestDetail(value)).toEqual(value);
  });
});

describe("parseTeacherParentReportRequest", () => {
  const valid = {
    id: 1,
    status: "PENDING",
    parent: VALID_USER,
    student: VALID_STUDENT,
    submission_id: 10,
    assessment_id: 20,
    assessment_title: "Fractions Quiz",
    submitted_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-02T00:00:00Z",
    reviewed_at: null,
  };

  it("parses a valid teacher request", () => {
    expect(parseTeacherParentReportRequest(valid)).toEqual(valid);
  });

  it("rejects a malformed parent identity", () => {
    expect(
      parseTeacherParentReportRequest({ ...valid, parent: {} }),
    ).toBeNull();
  });
});

describe("parseParentPortalApiError", () => {
  it("parses a valid error", () => {
    expect(
      parseParentPortalApiError({
        code: "parent_report_request.already_exists",
        detail: "A report request already exists for this result.",
      }),
    ).toEqual({
      code: "parent_report_request.already_exists",
      detail: "A report request already exists for this result.",
    });
  });

  it("rejects a malformed error", () => {
    expect(parseParentPortalApiError({ code: "x" })).toBeNull();
  });
});
