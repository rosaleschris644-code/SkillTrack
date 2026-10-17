import { describe, expect, it } from "vitest";

import {
  parseTeacherDashboardSummary,
  type TeacherDashboardAnalyticsSummary,
  type TeacherDashboardActivitySummary,
} from "@/lib/assessments/types";

function withEvents(): TeacherDashboardActivitySummary {
  return { ...valid(), activity_events: [
    { event_type: "PARENT_REPORT_APPROVED", source_id: 9, occurred_at: "2026-10-14T00:00:00Z",
      assessment_id: 7, assessment_title: "Reading", submission_status: null },
    { event_type: "PARENT_REPORT_REJECTED", source_id: 8, occurred_at: "2026-10-13T00:00:00Z",
      assessment_id: 7, assessment_title: "Reading", submission_status: null },
    { event_type: "SUBMISSION_RECEIVED", source_id: 7, occurred_at: "2026-10-12T00:00:00Z",
      assessment_id: 7, assessment_title: "Reading", submission_status: "SCORED" },
  ] };
}

describe("Teacher dashboard activity opt-in contract", () => {
  it("accepts exactly fifteen fields, including an empty event list, without changing legacy data", () => {
    const data = withEvents();
    expect(parseTeacherDashboardSummary(data)).toEqual(data);
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [] })).toEqual({ ...data, activity_events: [] });
    expect(parseTeacherDashboardSummary(valid())).toEqual(valid());
    expect(parseTeacherDashboardSummary({ ...data, unexpected: true })).toBeNull();
    for (const key of Object.keys(data)) {
      const partial = Object.fromEntries(Object.entries(data).filter(([name]) => name !== key));
      expect(parseTeacherDashboardSummary(partial)).toEqual(key === "activity_events" ? valid() : null);
    }
  });

  it("rejects every missing or extra event field and inherited properties", () => {
    const data = withEvents();
    const item = data.activity_events[0];
    for (const key of Object.keys(item)) {
      const partial = Object.fromEntries(Object.entries(item).filter(([name]) => name !== key));
      expect(parseTeacherDashboardSummary({ ...data, activity_events: [partial] })).toBeNull();
    }
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [{ ...item, private: "secret" }] })).toBeNull();
    const { event_type, ...rest } = item;
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [Object.assign(Object.create({ event_type }), rest, { extra: true })] })).toBeNull();
    expect(parseTeacherDashboardSummary(Object.assign(Object.create({ activity_events: [] }), valid(), { extra: true }))).toBeNull();
  });

  it.each([-1, 0, 1.2, "1", true, null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects invalid event IDs: %s", (value) => {
    const data = withEvents();
    for (const key of ["source_id", "assessment_id"]) {
      expect(parseTeacherDashboardSummary({ ...data, activity_events: [{ ...data.activity_events[0], [key]: value }] })).toBeNull();
    }
  });

  it.each([null, "", "not a date", "2026-02-30T00:00:00Z", "2026-10-13T00:00:00", "2026-10-13T00:00:00+99:00"])("rejects invalid event timestamps: %s", (occurred_at) => {
    const data = withEvents();
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [{ ...data.activity_events[0], occurred_at }] })).toBeNull();
  });

  it("enforces event types, status combinations, title types, array bounds and composite identity", () => {
    const data = withEvents();
    for (const event_type of ["SCORED", "ASSESSMENT_PUBLISHED", null, [], {}]) {
      expect(parseTeacherDashboardSummary({ ...data, activity_events: [{ ...data.activity_events[0], event_type }] })).toBeNull();
    }
    for (const status of ["APPROVED", "IN_PROGRESS", null, 1]) {
      expect(parseTeacherDashboardSummary({ ...data, activity_events: [{ ...data.activity_events[2], submission_status: status }] })).toBeNull();
    }
    for (const submission_status of [undefined, "SCORED", false]) {
      expect(parseTeacherDashboardSummary({ ...data, activity_events: [{ ...data.activity_events[0], submission_status }] })).toBeNull();
    }
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [{ ...data.activity_events[0], assessment_title: 12 }] })).toBeNull();
    expect(parseTeacherDashboardSummary({ ...data, activity_events: null })).toBeNull();
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [...data.activity_events, data.activity_events[0]] })).toBeNull();
    const five = Array.from({ length: 5 }, (_, index) => ({ ...data.activity_events[0], source_id: 10 - index }));
    expect(parseTeacherDashboardSummary({ ...data, activity_events: five })).not.toBeNull();
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [...five, { ...five[0], source_id: 1 }] })).toBeNull();
    for (const status of ["SUBMITTED", "SCORED", "RESULT_PUBLISHED"]) {
      expect(parseTeacherDashboardSummary({ ...data, activity_events: [{ ...data.activity_events[2], submission_status: status }] })).not.toBeNull();
    }
  });

  it("checks instant order across offsets and microseconds, including deterministic ID and type ties", () => {
    const data = withEvents();
    const approval = { ...data.activity_events[0], source_id: 7, occurred_at: "2026-10-12T08:00:00.000001+08:00" };
    const receipt = { ...data.activity_events[2], occurred_at: "2026-10-12T00:00:00.000002Z" };
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [receipt, approval] })).not.toBeNull();
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [approval, receipt] })).toBeNull();
    const tiedReceipt = { ...receipt, occurred_at: "2026-10-12T00:00:00.000001Z" };
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [approval, tiedReceipt] })).not.toBeNull();
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [tiedReceipt, approval] })).toBeNull();
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [approval, { ...approval, source_id: 8 }] })).toBeNull();
    expect(parseTeacherDashboardSummary({ ...data, activity_events: [...data.activity_events].reverse() })).toBeNull();
  });

  it("preserves microsecond ordering before the epoch and near the supported year limit", () => {
    const data = withEvents();
    for (const date of ["1969-12-31T23:59:59", "9999-12-31T23:59:59"]) {
      const newer = { ...data.activity_events[2], occurred_at: `${date}.999999Z` };
      const older = { ...data.activity_events[0], occurred_at: `${date}.999998Z` };
      expect(parseTeacherDashboardSummary({ ...data, activity_events: [newer, older] })).not.toBeNull();
      expect(parseTeacherDashboardSummary({ ...data, activity_events: [older, newer] })).toBeNull();
    }
  });
});

function valid(): TeacherDashboardAnalyticsSummary {
  return {
    assessments_total: 3, assessments_draft: 1, assessments_published: 1,
    assignments_total: 4, submissions_total: 3, recommendations_pending: 1,
    responses_needing_review: 1, parent_requests_pending: 1,
    grading_attention: [], active_assessments: [], results_sampled: 2,
    performance_trend: [1, 2].map((id) => ({
      submission_id: id, assignment_id: id + 10, assessment_id: 7,
      assessment_title: "Reading", submitted_at: "2026-10-12T10:00:00.123456+08:00",
      percentage: id === 1 ? 0 : 100,
    })),
    skill_performance: [{
      skill_id: 8, skill_name: "Comprehension", earned: 3, possible: 5,
      percentage: 60, level: "Developing",
    }],
    recent_activity: [{
      submission_id: 2, assessment_id: 7, assessment_title: "Reading",
      submitted_at: "2026-10-12T02:00:00Z", status: "SCORED",
    }],
  };
}

describe("Teacher dashboard analytics compatibility", () => {
  it("preserves exactly 6, 10, and 14 fields without fabricating analytics", () => {
    const analytics = valid();
    const operational = Object.fromEntries(Object.entries(analytics).slice(0, 10));
    const legacy = Object.fromEntries(Object.entries(analytics).slice(0, 6));
    for (const value of [legacy, operational, analytics]) {
      expect(parseTeacherDashboardSummary(value)).toEqual(value);
    }
  });

  it.each([0, 1, 2, 20])("accepts sample size %i with the prescribed trend length", (count) => {
    const data = valid();
    data.results_sampled = count;
    data.performance_trend = count < 2 ? [] : Array.from({ length: count }, (_, i) => ({
      ...data.performance_trend[0], submission_id: i + 1, assignment_id: i + 10,
    }));
    data.skill_performance = [];
    data.recent_activity = [];
    expect(parseTeacherDashboardSummary(data)).toEqual(data);
  });

  it("accepts maximum previews and backend-authoritative ordering", () => {
    const data = valid();
    data.performance_trend.reverse();
    data.skill_performance = Array.from({ length: 20 }, (_, i) => ({ ...data.skill_performance[0], skill_id: i + 1 }));
    data.recent_activity = Array.from({ length: 5 }, (_, i) => ({ ...data.recent_activity[0], submission_id: i + 1 }));
    expect(parseTeacherDashboardSummary(data)).toEqual(data);
  });

  it("rejects every missing root field, partial analytics, and unknown fields", () => {
    const data = valid();
    for (const key of Object.keys(data)) {
      const partial = Object.fromEntries(Object.entries(data).filter(([name]) => name !== key));
      expect(parseTeacherDashboardSummary(partial)).toBeNull();
    }
    expect(parseTeacherDashboardSummary({ ...data, private_field: "secret" })).toBeNull();
  });

  it("rejects missing or extra nested fields", () => {
    for (const key of ["performance_trend", "skill_performance", "recent_activity"] as const) {
      const data = valid();
      const item = data[key][0];
      for (const field of Object.keys(item)) {
        expect(parseTeacherDashboardSummary({
          ...data, [key]: [Object.fromEntries(Object.entries(item).filter(([name]) => name !== field)), ...data[key].slice(1)],
        })).toBeNull();
      }
      expect(parseTeacherDashboardSummary({ ...data, [key]: [{ ...item, private_field: "secret" }, ...data[key].slice(1)] })).toBeNull();
    }
  });

  it("rejects unsafe and malformed numeric values throughout analytics", () => {
    const bad = [-1, 1.5, "1", true, null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];
    for (const value of bad) {
      expect(parseTeacherDashboardSummary({ ...valid(), results_sampled: value })).toBeNull();
      for (const [key, fields] of [
        ["performance_trend", ["submission_id", "assignment_id", "assessment_id", "percentage"]],
        ["skill_performance", ["skill_id", "earned", "possible", "percentage"]],
        ["recent_activity", ["submission_id", "assessment_id"]],
      ] as const) {
        for (const field of fields) {
          const data = valid();
          const items = data[key];
          expect(parseTeacherDashboardSummary({ ...data, [key]: [{ ...items[0], [field]: value }, ...items.slice(1)] })).toBeNull();
        }
      }
    }
  });

  it("enforces positive IDs, positive possible points, and score bounds", () => {
    const data = valid();
    for (const key of ["submission_id", "assignment_id", "assessment_id"] as const) {
      expect(parseTeacherDashboardSummary({ ...data, performance_trend: [{ ...data.performance_trend[0], [key]: 0 }, data.performance_trend[1]] })).toBeNull();
    }
    for (const patch of [{ skill_id: 0 }, { possible: 0 }, { earned: 6 }, { percentage: 101 }, { level: "Excellent" }]) {
      expect(parseTeacherDashboardSummary({ ...data, skill_performance: [{ ...data.skill_performance[0], ...patch }] })).toBeNull();
    }
    for (const key of ["submission_id", "assessment_id"] as const) {
      expect(parseTeacherDashboardSummary({ ...data, recent_activity: [{ ...data.recent_activity[0], [key]: 0 }] })).toBeNull();
    }
    expect(parseTeacherDashboardSummary({ ...data, performance_trend: [{ ...data.performance_trend[0], percentage: 101 }, data.performance_trend[1]] })).toBeNull();
  });

  it("rejects invalid dates and non-string titles and skill names", () => {
    for (const date of ["2026-02-30T10:00:00Z", "2026-10-12", "yesterday", "2026-10-12T25:00:00Z", null]) {
      const data = valid();
      for (const key of ["performance_trend", "recent_activity"] as const) {
        expect(parseTeacherDashboardSummary({ ...data, [key]: data[key].map((item) => ({ ...item, submitted_at: date })) })).toBeNull();
      }
    }
    const data = valid();
    expect(parseTeacherDashboardSummary({ ...data, skill_performance: [{ ...data.skill_performance[0], skill_name: null }] })).toBeNull();
    for (const key of ["performance_trend", "recent_activity"] as const) {
      expect(parseTeacherDashboardSummary({ ...data, [key]: data[key].map((item) => ({ ...item, assessment_title: 7 })) })).toBeNull();
    }
  });

  it.each(["SUBMITTED", "SCORED", "RESULT_PUBLISHED"] as const)("accepts activity status %s", (status) => {
    const data = valid();
    data.recent_activity[0].status = status;
    expect(parseTeacherDashboardSummary(data)).toEqual(data);
  });

  it("rejects unknown activity status and duplicate identities", () => {
    const data = valid();
    expect(parseTeacherDashboardSummary({ ...data, recent_activity: [{ ...data.recent_activity[0], status: "APPROVED" }] })).toBeNull();
    for (const field of ["submission_id", "assignment_id"] as const) {
      expect(parseTeacherDashboardSummary({ ...data, performance_trend: [data.performance_trend[0], { ...data.performance_trend[1], [field]: data.performance_trend[0][field] }] })).toBeNull();
    }
    for (const key of ["skill_performance", "recent_activity"] as const) {
      expect(parseTeacherDashboardSummary({ ...data, [key]: [data[key][0], data[key][0]] })).toBeNull();
    }
  });

  it("rejects oversized, non-array previews and inconsistent trend samples", () => {
    for (const [key, limit] of [["performance_trend", 20], ["skill_performance", 20], ["recent_activity", 5]] as const) {
      const data = valid();
      const oversized = Array.from({ length: limit + 1 }, (_, i) => ({
        ...data[key][0], submission_id: i + 1, assignment_id: i + 1, skill_id: i + 1,
      }));
      // Keep each item's exact shape, so failure exercises the array bound.
      const items = oversized.map((item) => Object.fromEntries(
        Object.keys(data[key][0]).map((field) => [field, item[field as keyof typeof item]]),
      ));
      expect(parseTeacherDashboardSummary({ ...data, [key]: items })).toBeNull();
      expect(parseTeacherDashboardSummary({ ...data, [key]: null })).toBeNull();
    }
    for (const count of [0, 1, 3, 21]) {
      expect(parseTeacherDashboardSummary({ ...valid(), results_sampled: count })).toBeNull();
    }
  });

  it("retains strict operational validation within the analytics contract", () => {
    expect(parseTeacherDashboardSummary({ ...valid(), responses_needing_review: -1 })).toBeNull();
    expect(parseTeacherDashboardSummary({ ...valid(), active_assessments: [{ assessment_id: 1 }] })).toBeNull();
  });
});
