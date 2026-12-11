import { describe, expect, it } from "vitest";

import {
  parseParentDashboardSummary,
  parseApprovedParentReport,
  parseLinkedStudentList,
  parseParentPortalApiError,
  parseParentReportRequestDetail,
  parseParentReportRequestSummary,
  parseReportableSubmission,
  parseTeacherParentReportRequest,
  parseTeacherParentReportRequestList,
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

describe("parseParentDashboardSummary", () => {
  const empty = {
    verified_learners_total: 0, pending_requests_total: 0, approved_reports_total: 0,
    verified_learners: [], pending_requests: [], recent_approved_reports: [],
  };
  const pending = { request_id: 17, learner: VALID_STUDENT, assessment_title: "Fractions", created_at: "2026-10-12T10:20:30.123456Z" };
  const approved = { request_id: 18, learner: VALID_STUDENT, assessment_title: "Addition", reviewed_at: "2026-10-12T18:20:30+08:00" };
  const valid = { ...empty, verified_learners_total: 12, pending_requests_total: 9, approved_reports_total: 27,
    verified_learners: [VALID_STUDENT], pending_requests: [pending], recent_approved_reports: [approved] };

  it.each([empty, valid])("accepts empty and complete metadata preserving authoritative counts", (value) => {
    expect(parseParentDashboardSummary(value)).toEqual(value);
  });

  it("accepts five entries and request learners outside the capped learner preview", () => {
    const value = { ...valid,
      verified_learners: Array.from({ length: 5 }, (_, index) => ({ ...VALID_STUDENT, id: index + 100 })),
      pending_requests: Array.from({ length: 5 }, (_, index) => ({ ...pending, request_id: index + 1 })),
      recent_approved_reports: Array.from({ length: 5 }, (_, index) => ({ ...approved, request_id: index + 10 })),
    };
    expect(parseParentDashboardSummary(value)).toEqual(value);
  });

  it.each(Object.keys(empty))("rejects missing root key %s", (key) => {
    const value: Record<string, unknown> = { ...valid };
    delete value[key];
    expect(parseParentDashboardSummary(value)).toBeNull();
  });

  it.each([null, [], "summary", { ...valid, percentage: 100 }, { ...valid, report: {} }])("rejects nonobjects and unexpected root fields", (value) => {
    expect(parseParentDashboardSummary(value)).toBeNull();
  });

  it.each(["verified_learners_total", "pending_requests_total", "approved_reports_total"])("rejects invalid %s", (key) => {
    for (const number of [-1, 1.5, "1", true, null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(parseParentDashboardSummary({ ...valid, [key]: number })).toBeNull();
    }
  });

  it.each(["verified_learners", "pending_requests", "recent_approved_reports"] as const)("rejects oversized, malformed, or duplicate %s", (key) => {
    for (const value of [null, {}, [null], [valid[key][0], valid[key][0]], Array(6).fill(valid[key][0])]) {
      expect(parseParentDashboardSummary({ ...valid, [key]: value })).toBeNull();
    }
  });

  it.each([0, -1, 1.5, "2", true, null, Number.MAX_SAFE_INTEGER + 1])("rejects unsafe or invalid IDs %s at every level", (id) => {
    expect(parseParentDashboardSummary({ ...valid, verified_learners: [{ ...VALID_STUDENT, id }] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, pending_requests: [{ ...pending, request_id: id }] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, recent_approved_reports: [{ ...approved, request_id: id }] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, pending_requests: [{ ...pending, learner: { ...VALID_STUDENT, id } }] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, recent_approved_reports: [{ ...approved, learner: { ...VALID_STUDENT, id } }] })).toBeNull();
  });

  it.each([null, [], { ...VALID_STUDENT, username: " " }, { ...VALID_STUDENT, first_name: null },
    { ...VALID_STUDENT, last_name: 4 }, { id: 2, username: "student" }, { ...VALID_STUDENT, email: "private" }])("rejects malformed or expanded identities everywhere", (learner) => {
    expect(parseParentDashboardSummary({ ...valid, verified_learners: [learner] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, pending_requests: [{ ...pending, learner }] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, recent_approved_reports: [{ ...approved, learner }] })).toBeNull();
  });

  it.each(["request_id", "learner", "assessment_title", "created_at"])("rejects missing pending key %s", (key) => {
    const item: Record<string, unknown> = { ...pending };
    delete item[key];
    expect(parseParentDashboardSummary({ ...valid, pending_requests: [item] })).toBeNull();
  });

  it.each(["request_id", "learner", "assessment_title", "reviewed_at"])("rejects missing approved key %s", (key) => {
    const item: Record<string, unknown> = { ...approved };
    delete item[key];
    expect(parseParentDashboardSummary({ ...valid, recent_approved_reports: [item] })).toBeNull();
  });

  it.each([null, "invalid", "2026-10-12", "2026-10-12T10:20:30", "2026-02-29T10:20:30Z",
    "2026-04-31T10:20:30Z", "2026-13-01T10:20:30Z", "2026-01-00T10:20:30Z",
    "2026-10-12T24:00:00Z", "2026-10-12T10:60:00Z", "2026-10-12T10:00:60Z",
    "2026-10-12T10:20:30+24:00", "2026-10-12T10:20:30+08:60", "0000-01-01T00:00:00Z"])("rejects invalid timestamp %s", (timestamp) => {
    expect(parseParentDashboardSummary({ ...valid, pending_requests: [{ ...pending, created_at: timestamp }] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, recent_approved_reports: [{ ...approved, reviewed_at: timestamp }] })).toBeNull();
  });

  it("accepts leap days, empty names, and valid zero-offset timestamps", () => {
    expect(parseParentDashboardSummary({ ...valid,
      verified_learners: [{ ...VALID_STUDENT, first_name: "", last_name: "" }],
      pending_requests: [{ ...pending, created_at: "2024-02-29T10:20:30+00:00" }],
    })).not.toBeNull();
  });

  it.each(["earned_points", "total_points", "percentage", "skill_breakdown", "recommendation", "answers", "report"])("rejects protected preview field %s", (field) => {
    expect(parseParentDashboardSummary({ ...valid, pending_requests: [{ ...pending, [field]: "private" }] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, recent_approved_reports: [{ ...approved, [field]: "private" }] })).toBeNull();
  });

  it.each([null, 4, "", " "])("rejects invalid assessment titles", (assessment_title) => {
    expect(parseParentDashboardSummary({ ...valid, pending_requests: [{ ...pending, assessment_title }] })).toBeNull();
    expect(parseParentDashboardSummary({ ...valid, recent_approved_reports: [{ ...approved, assessment_title }] })).toBeNull();
  });
});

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

  it.each([
    { status: "APPROVED" },
    { status: "REJECTED", reviewed_at: "invalid" },
    { reviewed_at: "2026-01-03T00:00:00Z" },
    { id: Number.MAX_SAFE_INTEGER + 1 },
    { assessment_id: 0 },
    { submitted_at: "2026-02-30T00:00:00Z" },
  ])("rejects incompatible Teacher payload fields %j", (override) => {
    expect(parseTeacherParentReportRequest({ ...valid, ...override })).toBeNull();
  });

  it("accepts supported microseconds and timezone offsets and rejects duplicate request identities", () => {
    const approved = { ...valid, status: "APPROVED", reviewed_at: "2026-01-03T08:00:00.123456+08:00" };
    expect(parseTeacherParentReportRequest(approved)).toEqual(approved);
    expect(parseTeacherParentReportRequestList([valid, approved])).toBeNull();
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
