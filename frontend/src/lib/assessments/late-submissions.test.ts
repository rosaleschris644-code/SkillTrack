import { afterEach, describe, expect, it, vi } from "vitest";
import { assignStudentToAssessment } from "./client";
import { parseClassAssignmentInput, parseClassAssignmentSummary, parseStudentAssessmentTiming, parseStudentAssignmentListItem } from "./types";

const assignment = { id: 1, assessment_id: 2, assessment_title: "Quiz", assessment_status: "PUBLISHED",
  available_from: null, due_at: "2026-11-14T00:00:00Z", assigned_at: "2026-11-13T00:00:00Z",
  is_submitted: false, submitted_at: null, result_available: false };
const timing = { status: "UNTIMED", availability_code: null, available_from: null,
  due_at: assignment.due_at, started_at: null, expires_at: null, effective_cutoff: null,
  server_now: "2026-11-14T01:00:00Z" };
afterEach(() => vi.unstubAllGlobals());
describe("late submission contracts", () => {
  it.each([true, false])("only confirms individual opt-in when the server echoes it: %s", async (echo) => {
    const record = { id: 1, student_id: 1, student_username: "qa", student_first_name: "", student_last_name: "",
      available_from: null, due_at: null, assigned_at: "2026-11-14T00:00:00Z", is_submitted: false,
      has_submission_history: false, current_attempt_number: 1, current_attempt_status: "READY", can_grant_retake: false,
      allow_late_submissions: echo };
    const fetch = vi.fn().mockResolvedValue(Response.json(record, { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    const result = await assignStudentToAssessment(2, { student_id: 1, allow_late_submissions: true }, new AbortController().signal);
    expect(result.ok).toBe(echo);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ student_id: 1, allow_late_submissions: true });
  });

  it("validates the optional authoritative attempt expiry", () => {
    expect(parseStudentAssignmentListItem({ ...assignment, attempt_expires_at: "2026-11-14T01:00:00Z" })?.attempt_expires_at).toBe("2026-11-14T01:00:00Z");
    expect(parseStudentAssignmentListItem({ ...assignment, attempt_expires_at: "bad" })).toBeNull();
  });
  it.each([true, false, undefined])("preserves a valid optional policy %s without changing dates", (policy) => {
    const extra = policy === undefined ? {} : { allow_late_submissions: policy };
    expect(parseStudentAssignmentListItem({ ...assignment, ...extra })).toEqual({ ...assignment, ...extra });
    expect(parseStudentAssessmentTiming({ ...timing, ...extra })).toEqual({ ...timing, ...extra });
    expect(parseClassAssignmentInput({ classes: [{ teaching_class_id: 1, ...extra }] })).toEqual({ classes: [{ teaching_class_id: 1, ...extra }] });
  });
  it.each([null, "true", 1, {}])("rejects malformed policy %s rather than enabling it", (policy) => {
    expect(parseStudentAssignmentListItem({ ...assignment, allow_late_submissions: policy })).toBeNull();
    expect(parseStudentAssessmentTiming({ ...timing, allow_late_submissions: policy })).toBeNull();
    expect(parseClassAssignmentInput({ classes: [{ teaching_class_id: 1, allow_late_submissions: policy }] })).toBeNull();
  });
  it("requires the confirmed class policy to match the requested opt-in", () => {
    const input = { classes: [{ teaching_class_id: 1, allow_late_submissions: true }] };
    const summary = { assessment_id: 2, roster_reference_date: "2026-11-14", class_assignments_created: 1,
      student_assignments_created: 1, classes: [{ class_assignment_id: 1, teaching_class_id: 1, recipient_count: 1,
        available_from: null, due_at: null, allow_late_submissions: true }] };
    expect(parseClassAssignmentSummary(summary, 2, input)).not.toBeNull();
    expect(parseClassAssignmentSummary({ ...summary, classes: [{ ...summary.classes[0], allow_late_submissions: false }] }, 2, input)).toBeNull();
  });
});
