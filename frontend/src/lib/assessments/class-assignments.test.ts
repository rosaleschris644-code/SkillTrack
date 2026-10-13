import { describe, expect, it } from "vitest";
import { parseClassAssignmentInput, parseClassAssignmentSummary, parseClassAssignmentApiError, type ClassAssignmentSummary } from "./types";

const summary = (): ClassAssignmentSummary => ({ assessment_id: 9, roster_reference_date: "2026-10-13",
  class_assignments_created: 1, student_assignments_created: 2,
  classes: [{ class_assignment_id: 8, teaching_class_id: 12, recipient_count: 2, available_from: null, due_at: null }] });

describe("class assignment contracts", () => {
  it.each([
    "2026-10-16T17:00:00+08", "2026-10-16 17:00:00+08:00",
    "2026-10-16T17:00:00+08:00", "2026-10-16T17:00:00+0800",
    "2026-10-16T09:00:00Z", "2026-10-16T08:00:00-01",
  ])("preserves backend-compatible timestamp %s", (due_at) => {
    const input = { classes: [{ teaching_class_id: 12, due_at }] };
    expect(parseClassAssignmentInput(input)).toEqual(input);
    const response = summary();
    response.classes[0].due_at = "2026-10-16T09:00:00Z";
    expect(parseClassAssignmentSummary(response, 9, input)).toEqual(response);
  });
  it.each([
    ["2026-10-16 17:00:00+08:00", "2026-10-16T10:00:00Z", true],
    ["2026-10-16T10:00:00+08", "2026-10-16 09:00:00+06:00", true],
    ["2026-10-16T10:00:00Z", "2026-10-16 17:00:00+08:00", false],
    ["2026-10-16T17:00:00+08", "2026-10-16T09:00:00Z", false],
  ] as const)("compares actual instants %s / %s", (available_from, due_at, valid) => {
    expect(parseClassAssignmentInput({ classes: [{ teaching_class_id: 12, available_from, due_at }] }) !== null).toBe(valid);
  });
  it.each([
    "2026-10-16 17:00:00", "2026-02-30 17:00:00+08:00", "2026-02-30T17:00:00+08",
    "2026-10-16T17:00:00+24", "2026-10-16 17:00:00+08:60", "2026-10-16T17:00:00+8",
  ])("rejects malformed or timezone-less extended forms %s", (due_at) => {
    expect(parseClassAssignmentInput({ classes: [{ teaching_class_id: 12, due_at }] })).toBeNull();
  });
  it("correlates classes by identity rather than response order", () => {
    const input = { classes: [{ teaching_class_id: 12, due_at: "2026-10-16T17:00:00+08" }, { teaching_class_id: 13 }] };
    const response = summary();
    response.classes[0].due_at = "2026-10-16T09:00:00Z";
    response.classes.unshift({ ...summary().classes[0], class_assignment_id: 10, teaching_class_id: 13 });
    response.class_assignments_created = 2; response.student_assignments_created = 4;
    expect(parseClassAssignmentSummary(response, 9, input)).toEqual(response);
  });
  it("accepts omitted/null schedules, multiple classes, and the 50-class boundary", () => {
    expect(parseClassAssignmentInput({ classes: [{ teaching_class_id: 12 }] })).not.toBeNull();
    const classes = Array.from({ length: 50 }, (_, i) => ({ teaching_class_id: i + 1,
      available_from: null, due_at: "2026-10-16T17:00:00+08:00" }));
    expect(parseClassAssignmentInput({ classes })).toEqual({ classes });
    expect(parseClassAssignmentInput({ classes: [...classes, { teaching_class_id: 51 }] })).toBeNull();
  });
  it.each([[], [{ teaching_class_id: 1 }, { teaching_class_id: 1 }], [{ teaching_class_id: 0 }],
    [{ teaching_class_id: true }], [{ teaching_class_id: Number.MAX_SAFE_INTEGER + 1 }],
    [{ teaching_class_id: 1, student_id: 2 }], [{ teaching_class_id: 1, due_at: undefined }]].map((classes) => [classes] as const))("rejects invalid classes %j", (classes) => {
    expect(parseClassAssignmentInput({ classes })).toBeNull();
  });
  it.each(["2026-02-30T00:00:00Z", "2026-10-13T00:00:00", "2026-10-13T00:00:00+25:00", "wrong"]) ("rejects schedule %s", (due_at) => {
    expect(parseClassAssignmentInput({ classes: [{ teaching_class_id: 1, due_at }] })).toBeNull();
  });
  it("preserves distinct offsets and microsecond ordering", () => {
    const item = { teaching_class_id: 12, available_from: "2026-10-13T00:00:00.000001Z", due_at: "2026-10-13T00:00:00.000002Z" };
    expect(parseClassAssignmentInput({ classes: [item] })).not.toBeNull();
    expect(parseClassAssignmentInput({ classes: [{ ...item, due_at: item.available_from }] })).toBeNull();
    const response = summary();
    response.classes[0] = { ...response.classes[0], ...item };
    expect(parseClassAssignmentSummary(response, 9, { classes: [item] })).not.toBeNull();
  });
  it("accepts multiple independent schedules and equivalent normalized response timestamps", () => {
    const input = { classes: [
      { teaching_class_id: 12, available_from: "2026-10-15T08:00+0800", due_at: "2026-10-16T17:00:00+08:00" },
      { teaching_class_id: 13, available_from: null, due_at: null },
    ] };
    expect(parseClassAssignmentInput(input)).toEqual(input);
    const value = summary();
    value.classes[0].available_from = "2026-10-15T00:00:00Z";
    value.classes[0].due_at = "2026-10-16T09:00:00Z";
    value.classes.push({ ...summary().classes[0], class_assignment_id: 10, teaching_class_id: 13 });
    value.class_assignments_created = 2; value.student_assignments_created = 4;
    expect(parseClassAssignmentSummary(value, 9, input)).toEqual(value);
  });
  it("accepts the 50-context and 2,000-recipient limits without truncation", () => {
    const value = summary();
    value.classes = Array.from({ length: 50 }, (_, index) => ({ ...value.classes[0],
      class_assignment_id: index + 1, teaching_class_id: index + 1, recipient_count: 40 }));
    value.class_assignments_created = 50; value.student_assignments_created = 2000;
    expect(parseClassAssignmentSummary(value)).toEqual(value);
    expect(parseClassAssignmentSummary({ ...value, classes: [...value.classes, value.classes[0]] })).toBeNull();
  });
  it("accepts consistent success and rejects wrong assessment/class/schedule correlation", () => {
    expect(parseClassAssignmentSummary(summary(), 9, { classes: [{ teaching_class_id: 12 }] })).toEqual(summary());
    expect(parseClassAssignmentSummary(summary(), 10)).toBeNull();
    expect(parseClassAssignmentSummary(summary(), 9, { classes: [{ teaching_class_id: 11 }] })).toBeNull();
    expect(parseClassAssignmentSummary(summary(), 9, { classes: [{ teaching_class_id: 12, due_at: "2026-10-14T00:00:00Z" }] })).toBeNull();
  });
  it.each([
    { extra: 1 }, { roster_reference_date: "2026-02-30" }, { assessment_id: Number.MAX_SAFE_INTEGER + 1 },
    { class_assignments_created: 2 }, { student_assignments_created: 3 }, { student_assignments_created: 2001 }, { classes: [] },
  ])("rejects inconsistent summaries %j", (patch) => {
    expect(parseClassAssignmentSummary({ ...summary(), ...patch })).toBeNull();
  });
  it.each([{ extra: 1 }, { recipient_count: -1 }, { recipient_count: 0 }, { class_assignment_id: 0 }, { due_at: "bad" }])("rejects malformed nested fields %j", (patch) => {
    const value = summary();
    expect(parseClassAssignmentSummary({ ...value, classes: [{ ...value.classes[0], ...patch }] })).toBeNull();
  });
  it("rejects duplicate context or class IDs", () => {
    const value = summary();
    for (const patch of [{ teaching_class_id: 13 }, { class_assignment_id: 10 }]) {
      expect(parseClassAssignmentSummary({ ...value, class_assignments_created: 2, student_assignments_created: 4,
        classes: [value.classes[0], { ...value.classes[0], ...patch }] })).toBeNull();
    }
  });
  it("allows only fixed code/detail/status combinations", () => {
    const error = { code: "class_assignment.empty_roster", detail: "Every selected class must have an eligible current roster." };
    expect(parseClassAssignmentApiError(error, 409)).toEqual(error);
    expect(parseClassAssignmentApiError(error, 400)).toBeNull();
    expect(parseClassAssignmentApiError({ ...error, detail: "private backend detail" }, 409)).toBeNull();
    expect(parseClassAssignmentApiError({ ...error, extra: 1 }, 409)).toBeNull();
    expect(parseClassAssignmentApiError({ ...error, code: "unknown" }, 409)).toBeNull();
  });
});
