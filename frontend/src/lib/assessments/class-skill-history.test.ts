import { describe, expect, it } from "vitest";
import { parseClassSkillHistoryQuery, parseTeacherClassSkillHistoryPage } from "./types";

const context = { id: 8, assessment: { id: 9, title: "Arithmetic assessment", status: "PUBLISHED" }, teaching_class_id: 12,
  academic_year: { id: 1, name: "2026–2027" }, section: { id: 2, name: "Rizal" }, grade_level: { id: 3, name: "Grade 7" },
  subject: { id: 4, name: "Mathematics" }, roster_reference_date: "2026-10-14", created_at: "2026-10-14T00:00:00Z" };
const score = { earned: 3, possible: 5, percentage: 60, level: "Developing" };
const item = { context, assigned_recipients: 2, submitted_recipients: 1, eligible_scored_recipients: 1,
  skill_state: "AVAILABLE", skill_performance: score };
const page = { as_of: "2026-10-15T08:30:00.123456+08:00", page: 1, page_size: 25, total: 1, skill_id: 7,
  calculation_mode: "RETROSPECTIVE_CURRENT_RESULTS", ordering: "CREATED_AT_ASC_ID_ASC", results: [item] };
const parse = (value: unknown) => parseTeacherClassSkillHistoryPage(value, 12, 7);
const omit = (value: object, key: string) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));
const invalid = [-1, 1.5, "1", null, true, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];

describe("strict teacher class skill history", () => {
  it("preserves exact data, timezone, server rounding and performance levels", () => {
    expect(parse(page)).toEqual(page);
    const value = { ...page, results: [{ ...item, skill_performance: { earned: 1, possible: 8, percentage: 12, level: "Needs Improvement" } }] };
    expect(parse(value)).toEqual(value);
  });
  it.each(["NO_ELIGIBLE_RESULTS", "SKILL_NOT_COVERED", "PERFORMANCE_UNAVAILABLE", "AVAILABLE"])("validates %s semantics", (skill_state) => {
    const row = { ...item, skill_state, eligible_scored_recipients: skill_state === "NO_ELIGIBLE_RESULTS" ? 0 : 1,
      skill_performance: skill_state === "AVAILABLE" ? score : null };
    expect(parse({ ...page, results: [row] })?.results).toEqual([row]);
    expect(parse({ ...page, results: [{ ...row, skill_performance: skill_state === "AVAILABLE" ? null : score }] })).toBeNull();
    expect(parse({ ...page, results: [{ ...row, eligible_scored_recipients: skill_state === "NO_ELIGIBLE_RESULTS" ? 1 : 0 }] })).toBeNull();
  });
  it("distinguishes genuine zero/full scores from unavailable performance", () => {
    for (const skill_performance of [{ earned: 0, possible: 5, percentage: 0, level: "Needs Improvement" },
      { earned: 5, possible: 5, percentage: 100, level: "Proficient" }]) {
      expect(parse({ ...page, results: [{ ...item, skill_performance }] })?.results[0].skill_performance).toEqual(skill_performance);
    }
  });
  it("allows historical snapshots and closed/archived contexts without invented chronology", () => {
    const results = [item, { ...item, context: { ...context, id: 10, assessment: { ...context.assessment, id: 11, status: "CLOSED" },
      academic_year: { id: 5, name: "Earlier year" }, section: { id: 6, name: "Other section" }, created_at: "2025-01-01T00:00:00Z" } },
    { ...item, context: { ...context, id: 12, assessment: { ...context.assessment, status: "ARCHIVED" } } }];
    expect(parse({ ...page, results })?.results).toEqual(results);
  });
  it("accepts empty first/later pages and independent total counts", () => {
    for (const value of [{ ...page, total: 0, results: [] }, { ...page, page: 99, results: [] }, { ...page, total: 0 }]) {
      expect(parse(value)).toEqual(value);
    }
  });
  it("accepts fifty items, rejects overflow and duplicate context IDs", () => {
    const value = { ...page, page_size: 50, results: Array.from({ length: 50 }, (_, i) => ({ ...item, context: { ...context, id: i + 1 } })) };
    expect(parse(value)).toEqual(value);
    expect(parse({ ...value, results: [...value.results, { ...item, context: { ...context, id: 51 } }] })).toBeNull();
    expect(parse({ ...page, results: [item, item] })).toBeNull();
  });
  for (const [name, value, wrap] of [
    ["root", page, (value: unknown) => value],
    ["item", item, (value: unknown) => ({ ...page, results: [value] })],
    ["context", context, (value: unknown) => ({ ...page, results: [{ ...item, context: value }] })],
    ["assessment", context.assessment, (value: unknown) => ({ ...page, results: [{ ...item, context: { ...context, assessment: value } }] })],
    ["score", score, (value: unknown) => ({ ...page, results: [{ ...item, skill_performance: value }] })],
  ] as const) {
    it.each(Object.keys(value))(`rejects missing ${name} key %s`, (key) => expect(parse(wrap(omit(value, key)))).toBeNull());
    it(`rejects private extra fields at ${name}`, () => {
      for (const key of ["student_id", "answers", "correct_answer", "token"]) {
        expect(parse(wrap({ ...value, [key]: "private" }))).toBeNull();
      }
    });
  }
  it.each(["academic_year", "section", "grade_level", "subject"] as const)("strictly validates %s", (key) => {
    for (const value of [null, [], { id: 0, name: "Name" }, { id: 1 }, { name: "Name" },
      { id: 1, name: false }, { ...context[key], username: "private" }]) {
      expect(parse({ ...page, results: [{ ...item, context: { ...context, [key]: value } }] })).toBeNull();
    }
  });
  it.each(invalid)("rejects invalid numeric value %s", (value) => {
    for (const key of ["page", "page_size", "total", "skill_id"]) expect(parse({ ...page, [key]: value })).toBeNull();
    for (const key of ["assigned_recipients", "submitted_recipients", "eligible_scored_recipients"]) {
      expect(parse({ ...page, results: [{ ...item, [key]: value }] })).toBeNull();
    }
    for (const key of ["earned", "possible", "percentage"]) {
      expect(parse({ ...page, results: [{ ...item, skill_performance: { ...score, [key]: value } }] })).toBeNull();
    }
    expect(parseTeacherClassSkillHistoryPage(page, value as number)).toBeNull();
    expect(parseTeacherClassSkillHistoryPage(page, 12, value as number)).toBeNull();
  });
  it("rejects zero resource IDs, malformed pagination and missing results", () => {
    for (const key of ["page", "page_size", "skill_id"]) expect(parse({ ...page, [key]: 0 })).toBeNull();
    expect(parse({ ...page, page_size: 51 })).toBeNull();
    for (const results of [null, {}, true]) expect(parse({ ...page, results })).toBeNull();
    for (const overrides of [{ id: 0 }, { teaching_class_id: 0 }, { assessment: { ...context.assessment, id: 0 } },
      { assessment: { ...context.assessment, status: "DRAFT" } }]) {
      expect(parse({ ...page, results: [{ ...item, context: { ...context, ...overrides } }] })).toBeNull();
    }
  });
  it("enforces the 2000 cap and recipient ordering", () => {
    const row = { ...item, assigned_recipients: 2000, submitted_recipients: 2000, eligible_scored_recipients: 2000 };
    expect(parse({ ...page, results: [row] })).not.toBeNull();
    for (const overrides of [{ assigned_recipients: 2001 }, { submitted_recipients: 3 }, { eligible_scored_recipients: 2 }]) {
      expect(parse({ ...page, results: [{ ...item, ...overrides }] })).toBeNull();
    }
  });
  it("rejects impossible scores, levels, modes, orderings and states", () => {
    for (const overrides of [{ earned: 6 }, { possible: 0 }, { percentage: 101 }, { level: "Mastered" }]) {
      expect(parse({ ...page, results: [{ ...item, skill_performance: { ...score, ...overrides } }] })).toBeNull();
    }
    expect(parse({ ...page, calculation_mode: "FROZEN" })).toBeNull();
    expect(parse({ ...page, ordering: "NEWEST_FIRST" })).toBeNull();
    expect(parse({ ...page, results: [{ ...item, skill_state: "UNKNOWN" }] })).toBeNull();
  });
  it.each(["2026-10-14", "2026-10-14T00:00:00", "2026-02-29T00:00:00Z", "2026-10-14T24:00:00Z",
    "2026-10-14T00:00:00+24:00", "2026-10-14T00:00:00+08:60", "2026-10-14T00:00:00.1234567Z", "bad", null])(
    "rejects malformed as_of %s", (as_of) => expect(parse({ ...page, as_of })).toBeNull(),
  );
  it.each(["2024-02-29T00:00:00Z", "2026-10-14T01:30:00.1Z", "2026-10-14T01:30:00.123456-05:30"])(
    "preserves valid Django datetime %s", (as_of) => expect(parse({ ...page, as_of })?.as_of).toBe(as_of),
  );
  it("binds both selectors, including empty responses", () => {
    expect(parseTeacherClassSkillHistoryPage(page, 13, 7)).toBeNull();
    expect(parseTeacherClassSkillHistoryPage({ ...page, results: [] }, 12, 8)).toBeNull();
    expect(parseTeacherClassSkillHistoryPage(page)).toEqual(page);
  });
  it.each([null, [], true, "bad"])("rejects invalid root %s", (value) => expect(parse(value)).toBeNull());
});

describe("history query selectors", () => {
  it("accepts leading zeros, maximum safe IDs and leaves other queries untouched", () => {
    expect(parseClassSkillHistoryQuery("?teaching_class_id=0012&skill_id=0007&unknown=1")).toEqual({ teachingClassId: 12, skillId: 7 });
    expect(parseClassSkillHistoryQuery("?teaching_class_id=9007199254740991&skill_id=9007199254740991"))
      .toEqual({ teachingClassId: Number.MAX_SAFE_INTEGER, skillId: Number.MAX_SAFE_INTEGER });
  });
  it.each(["", "0", "-1", "1.5", "1e2", "%2B7", "9007199254740992", "00000000000000007", "７"])("rejects invalid selector %s", (value) => {
    expect(parseClassSkillHistoryQuery(`?teaching_class_id=12&skill_id=${value}`)).toBeNull();
    expect(parseClassSkillHistoryQuery(`?teaching_class_id=${value}&skill_id=7`)).toBeNull();
  });
  it.each(["", "?skill_id=7", "?teaching_class_id=12", "?teaching_class_id=12&skill_id=7&skill_id=7",
    "?teaching_class_id=12&teaching_class_id=12&skill_id=7"])("rejects missing/duplicate selectors %s", (search) => {
    expect(parseClassSkillHistoryQuery(search)).toBeNull();
  });
});
