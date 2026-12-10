import { beforeEach, describe, expect, it } from "vitest";
import { GRADING_DRAFT_TTL_MS, readGradingDraft, writeGradingDraft } from "@/lib/assessments/teacher-grading-drafts";
import type { PendingStudentAnswer } from "@/lib/assessments/types";

const scope = { teacherId: 9, assessmentId: 7, submissionId: 44 };
const key = "skilltrack:teacher-grading:v1:9:7:44:55";
const answer: PendingStudentAnswer = {
  id: 55, question_id: 66, question_prompt: "Prompt", question_type: "ESSAY", question_points: 5,
  text_response: "Private student response", enumeration_response: null,
  accepted_answer_groups: [], teacher_feedback: "",
  rubric_criteria: [{ id: 91, position: 1, title: "Accuracy", description: "Accuracy", max_points: 5 }],
};
beforeEach(() => sessionStorage.clear());

describe("Teacher grading session drafts", () => {
  it("stores only editable values and expiry, scoped to all exact identities", () => {
    const draft = { scores: { 91: "4" }, feedback: "Final feedback" };
    expect(writeGradingDraft(scope, 55, draft)).toBe(true);
    expect(readGradingDraft(scope, answer)).toEqual(draft);
    expect(Object.keys(JSON.parse(sessionStorage.getItem(key)!)).sort()).toEqual(["feedback", "savedAt", "scores"]);
    expect(sessionStorage.getItem(key)).not.toContain("Private student response");
    for (const other of [
      { ...scope, teacherId: 10 }, { ...scope, assessmentId: 8 }, { ...scope, submissionId: 45 },
    ]) expect(readGradingDraft(other, answer)).toBeNull();
    expect(readGradingDraft(scope, { ...answer, id: 56 })).toBeNull();
  });

  it.each([
    "invalid JSON",
    JSON.stringify({ scores: { 91: "4" }, feedback: "Old", savedAt: Date.now() - GRADING_DRAFT_TTL_MS - 1 }),
    JSON.stringify({ scores: { 92: "4" }, feedback: "Wrong criterion", savedAt: Date.now() }),
    JSON.stringify({ scores: { 91: true }, feedback: "Bad type", savedAt: Date.now() }),
    JSON.stringify({ scores: { 91: "1e999" }, feedback: "Not finite", savedAt: Date.now() }),
    JSON.stringify({ scores: {}, feedback: "x".repeat(5001), savedAt: Date.now() }),
    JSON.stringify({ scores: {}, feedback: "Unexpected data", savedAt: Date.now(), student_response: "private" }),
  ])("ignores and removes expired or malformed stored data %#", (raw) => {
    sessionStorage.setItem(key, raw);
    expect(readGradingDraft(scope, answer)).toBeNull();
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it("restores a bounded numeric score above the rubric maximum for Teacher correction", () => {
    const draft = { scores: { 91: "6" }, feedback: "Keep this feedback" };
    expect(writeGradingDraft(scope, 55, draft)).toBe(true);
    expect(readGradingDraft(scope, answer)).toEqual(draft);
  });

  it("rejects a draft from a changed rubric without storing response or criterion text", () => {
    const draft = { scores: { 91: "4" }, feedback: "Keep this feedback" };
    expect(writeGradingDraft(scope, 55, draft, answer)).toBe(true);
    expect(readGradingDraft(scope, answer)).toEqual(draft);
    expect(sessionStorage.getItem(key)).not.toMatch(/Private student response|Accuracy|Prompt/);
    const changed = { ...answer, rubric_criteria: [{ ...answer.rubric_criteria[0], max_points: 4 }] };
    expect(readGradingDraft(scope, changed)).toBeNull();
    expect(sessionStorage.getItem(key)).toBeNull();
  });
});
