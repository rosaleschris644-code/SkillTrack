import { describe, expect, it } from "vitest";
import {
  parseClassAnalyticsApiError, parseClassAnalyticsTeachingClassQuery,
  parseTeacherClassAnalyticsContext, parseTeacherClassAnalyticsContextsPage,
  parseTeacherClassSkillPerformance,
} from "./types";

const context = {
  id: 8, assessment: { id: 9, title: "Assessment", status: "PUBLISHED" }, teaching_class_id: 12,
  academic_year: { id: 1, name: "2026–2027" }, section: { id: 2, name: "Rizal" },
  grade_level: { id: 3, name: "Grade 7" }, subject: { id: 4, name: "Mathematics" },
  roster_reference_date: "2026-10-14", created_at: "2026-10-14T09:30:00.123456+08:00",
};
const page = { as_of: "2026-10-14", page: 1, page_size: 25, total: 1, results: [context] };
const skill = { skill_id: 1, skill_name: "Arithmetic", earned: 3, possible: 5, percentage: 60, level: "Developing" };
const performance = { as_of: page.as_of, context, assigned_recipients: 2, submitted_recipients: 1,
  eligible_scored_recipients: 1, has_eligible_results: true, skill_performance: [skill] };
const invalid = [undefined, null, true, "1", -1, 0, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];
const missingKey = (value: object, key: string) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));

describe("class analytics strict contracts", () => {
  it("preserves complete server data and all supported lifecycle states", () => {
    expect(parseTeacherClassAnalyticsContextsPage(page, 12)).toEqual(page);
    expect(parseTeacherClassSkillPerformance(performance, 8)).toEqual(performance);
    for (const status of ["PUBLISHED", "CLOSED", "ARCHIVED"]) {
      expect(parseTeacherClassAnalyticsContext({ ...context, assessment: { ...context.assessment, status } })).not.toBeNull();
    }
  });
  it("accepts empty pages including later pages without invented total consistency", () => {
    for (const value of [{ ...page, total: 0, results: [] }, { ...page, page: 99, total: 1, results: [] },
      { ...page, total: 0 }, { ...page, page_size: 50 }]) {
      expect(parseTeacherClassAnalyticsContextsPage(value)).toEqual(value);
    }
  });
  it("accepts exactly fifty contexts and rejects oversized pages and duplicate context IDs", () => {
    const value = { ...page, page_size: 50, total: 100, results: Array.from({ length: 50 }, (_, i) => ({ ...context, id: i + 1 })) };
    expect(parseTeacherClassAnalyticsContextsPage(value, 12)).toEqual(value);
    expect(parseTeacherClassAnalyticsContextsPage({ ...value, results: [...value.results, { ...context, id: 51 }] })).toBeNull();
    expect(parseTeacherClassAnalyticsContextsPage({ ...page, results: [context, context] })).toBeNull();
  });
  it.each(Object.keys(page))("rejects missing page key %s", (key) => {
    expect(parseTeacherClassAnalyticsContextsPage(missingKey(page, key))).toBeNull();
  });
  it.each(Object.keys(performance))("rejects missing performance key %s", (key) => {
    expect(parseTeacherClassSkillPerformance(missingKey(performance, key))).toBeNull();
  });
  it.each(Object.keys(context))("rejects missing context key %s", (key) => {
    expect(parseTeacherClassAnalyticsContext(missingKey(context, key))).toBeNull();
  });
  it.each(["academic_year", "section", "grade_level", "subject"] as const)("validates exact %s metadata", (key) => {
    for (const value of [null, [], { id: 0, name: "x" }, { id: 1 }, { id: 1, name: 2 },
      { id: Number.MAX_SAFE_INTEGER + 1, name: "x" }, { ...context[key], username: "private" }]) {
      expect(parseTeacherClassAnalyticsContext({ ...context, [key]: value })).toBeNull();
    }
  });
  it("rejects private/extra keys at every response boundary", () => {
    expect(parseTeacherClassAnalyticsContextsPage({ ...page, student: "private" })).toBeNull();
    expect(parseTeacherClassSkillPerformance({ ...performance, answers: [] })).toBeNull();
    expect(parseTeacherClassAnalyticsContext({ ...context, username: "private" })).toBeNull();
    expect(parseTeacherClassAnalyticsContext({ ...context, assessment: { ...context.assessment, correct_answer: "private" } })).toBeNull();
    expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: [{ ...skill, student_id: 7 }] })).toBeNull();
  });
  it.each(invalid)("rejects invalid resource ID %s", (id) => {
    for (const key of ["id", "teaching_class_id"]) expect(parseTeacherClassAnalyticsContext({ ...context, [key]: id })).toBeNull();
    expect(parseTeacherClassAnalyticsContext({ ...context, assessment: { ...context.assessment, id } })).toBeNull();
    expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: [{ ...skill, skill_id: id }] })).toBeNull();
  });
  it("rejects missing/invalid assessment fields and unsupported status", () => {
    for (const value of [null, { id: 9, title: "x" }, { ...context.assessment, title: false }, { ...context.assessment, status: "DRAFT" }]) {
      expect(parseTeacherClassAnalyticsContext({ ...context, assessment: value })).toBeNull();
    }
  });
  it.each(["2026-02-29", "2024-02-30", "1900-02-29", "0000-01-01", "2026-13-01", "2026-01-00", "2026-1-01", "2026-10-14T00:00:00Z"])(
    "rejects invalid date-only value %s", (date) => {
      expect(parseTeacherClassAnalyticsContextsPage({ ...page, as_of: date })).toBeNull();
      expect(parseTeacherClassAnalyticsContext({ ...context, roster_reference_date: date })).toBeNull();
      expect(parseTeacherClassSkillPerformance({ ...performance, as_of: date })).toBeNull();
    },
  );
  it("accepts leap dates and Django timestamp fractions/offsets", () => {
    for (const date of ["2024-02-29", "2000-02-29"]) {
      expect(parseTeacherClassAnalyticsContextsPage({ ...page, as_of: date })).not.toBeNull();
    }
    for (const created_at of ["2026-10-14T01:30:00Z", "2026-10-14T01:30:00.1Z", context.created_at]) {
      expect(parseTeacherClassAnalyticsContext({ ...context, created_at })?.created_at).toBe(created_at);
    }
  });
  it.each(["2026-02-29T00:00:00Z", "2026-10-14T09:30:00", "2026-10-14T24:00:00Z", "2026-10-14T00:00:00+24:00", "2026-10-14T00:00:00+08:60", "bad", null])(
    "rejects malformed created timestamp %s", (created_at) => expect(parseTeacherClassAnalyticsContext({ ...context, created_at })).toBeNull(),
  );
  it("rejects malformed pagination and count values", () => {
    for (const number of invalid.filter((value) => value !== 0)) {
      expect(parseTeacherClassAnalyticsContextsPage({ ...page, total: number })).toBeNull();
      for (const key of ["assigned_recipients", "submitted_recipients", "eligible_scored_recipients"]) {
        expect(parseTeacherClassSkillPerformance({ ...performance, [key]: number })).toBeNull();
      }
    }
    for (const value of invalid) for (const key of ["page", "page_size"]) {
      expect(parseTeacherClassAnalyticsContextsPage({ ...page, [key]: value })).toBeNull();
    }
    expect(parseTeacherClassAnalyticsContextsPage({ ...page, page_size: 51 })).toBeNull();
    expect(parseTeacherClassSkillPerformance({ ...performance, assigned_recipients: 2001 })).toBeNull();
    expect(parseTeacherClassSkillPerformance({ ...performance, assigned_recipients: 2000 })).not.toBeNull();
  });
  it("enforces count ordering and boolean consistency", () => {
    for (const overrides of [{ submitted_recipients: 3 }, { eligible_scored_recipients: 2 },
      { has_eligible_results: false }, { has_eligible_results: 1 }]) {
      expect(parseTeacherClassSkillPerformance({ ...performance, ...overrides })).toBeNull();
    }
  });
  it("accepts zero eligible results only with no skill rows, and positive results with no active tags", () => {
    const empty = { ...performance, assigned_recipients: 0, submitted_recipients: 0, eligible_scored_recipients: 0,
      has_eligible_results: false, skill_performance: [] };
    expect(parseTeacherClassSkillPerformance(empty)).toEqual(empty);
    expect(parseTeacherClassSkillPerformance({ ...empty, skill_performance: [skill] })).toBeNull();
    expect(parseTeacherClassSkillPerformance({ ...empty, has_eligible_results: true })).toBeNull();
    expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: [] })).not.toBeNull();
  });
  it("preserves zero/full scores, server rounding, classification and order without recomputation", () => {
    const rows = [{ ...skill, skill_id: 3, earned: 0, percentage: 0, level: "Needs Improvement" },
      { ...skill, skill_id: 2, earned: 5, percentage: 100, level: "Proficient" },
      { ...skill, earned: 1, possible: 8, percentage: 12 }];
    expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: rows })?.skill_performance).toEqual(rows);
  });
  it("rejects malformed skills, missing keys, duplicate IDs and impossible bounds", () => {
    for (const key of Object.keys(skill)) expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: [missingKey(skill, key)] })).toBeNull();
    for (const overrides of [{ earned: -1 }, { earned: 6 }, { earned: 1.5 }, { possible: 0 }, { possible: "5" },
      { possible: Number.MAX_SAFE_INTEGER + 1 }, { percentage: -1 }, { percentage: 101 }, { percentage: 1.5 },
      { percentage: "60" }, { level: "Mastered" }, { skill_name: null }]) {
      expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: [{ ...skill, ...overrides }] })).toBeNull();
    }
    expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: [skill, skill] })).toBeNull();
    expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: null })).toBeNull();
  });
  it.each([21, 2001])("preserves all %s skills without a dashboard-preview cap", (count) => {
    const rows = Array.from({ length: count }, (_, index) => ({ ...skill, skill_id: index + 1 }));
    expect(parseTeacherClassSkillPerformance({ ...performance, skill_performance: rows })?.skill_performance).toEqual(rows);
  });
  it("rejects mismatched and invalid expected resource IDs", () => {
    expect(parseTeacherClassAnalyticsContextsPage(page, 13)).toBeNull();
    expect(parseTeacherClassSkillPerformance(performance, 9)).toBeNull();
    expect(parseTeacherClassAnalyticsContextsPage(page, 0)).toBeNull();
    expect(parseTeacherClassSkillPerformance(performance, Number.MAX_SAFE_INTEGER + 1)).toBeNull();
  });
  it.each([null, [], true, "bad"])("rejects non-object roots %s", (value) => {
    expect(parseTeacherClassAnalyticsContextsPage(value)).toBeNull();
    expect(parseTeacherClassSkillPerformance(value)).toBeNull();
  });
});

describe("class analytics query selector", () => {
  it("accepts backend-compatible decimal query IDs without dropping other parameters", () => {
    expect(parseClassAnalyticsTeachingClassQuery("?teaching_class_id=0012&page=2&unknown=1")).toBe(12);
    expect(parseClassAnalyticsTeachingClassQuery("?teaching_class_id=9007199254740991")).toBe(Number.MAX_SAFE_INTEGER);
  });
  it.each(["", "?teaching_class_id=", "?teaching_class_id=0", "?teaching_class_id=-1", "?teaching_class_id=1.5",
    "?teaching_class_id=%2B12", "?teaching_class_id=12&teaching_class_id=12", "?teaching_class_id=9007199254740992",
    "?teaching_class_id=00000000000000012", "?teaching_class_id=１２"])("rejects invalid selector %s", (search) => {
    expect(parseClassAnalyticsTeachingClassQuery(search)).toBeNull();
  });
});

describe("fixed class analytics errors", () => {
  it("rejects inherited code/detail and non-enumerable expected fields", () => {
    const code = "class_analytics.changed";
    const detail = "Class performance changed while loading. Please try again.";
    const inheritedCode = Object.assign(Object.create({ code }), { detail, extra: true });
    const inheritedDetail = Object.assign(Object.create({ detail }), { code, extra: true });
    const hiddenCode = Object.defineProperty({ detail, extra: true }, "code", { value: code });
    for (const value of [inheritedCode, inheritedDetail, hiddenCode, Object.create({ code, detail })]) {
      expect(parseClassAnalyticsApiError(value, 409)).toBeNull();
    }
    expect(parseClassAnalyticsApiError({ code, detail }, 409)).toEqual({ code, detail });
  });
  it.each([
    [400, "class_analytics.invalid_request", "Provide a teaching class and valid pagination parameters."],
    [409, "class_analytics.changed", "Class performance changed while loading. Please try again."],
    [413, "class_analytics.limit_exceeded", "This context exceeds the reporting limit of 2,000 retained recipients."],
  ] as const)("accepts only verified HTTP %s code/detail pairs", (status, code, detail) => {
    const value = { code, detail };
    expect(parseClassAnalyticsApiError(value, status)).toEqual(value);
    expect(parseClassAnalyticsApiError(value, 502)).toBeNull();
    expect(parseClassAnalyticsApiError({ code, detail: "private" }, status)).toBeNull();
    expect(parseClassAnalyticsApiError({ ...value, token: "private" }, status)).toBeNull();
    expect(parseClassAnalyticsApiError({ detail }, status)).toBeNull();
  });
});
