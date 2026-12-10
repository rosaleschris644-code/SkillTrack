import type { PendingStudentAnswer, TeacherResultDetail } from "@/lib/assessments/types";

export type ResultIdentity = Pick<TeacherResultDetail,
  "assessment_id" | "assignment_id" | "id" | "student_id" | "attempt_number"
>;

export function matchesResultIdentity(expected: ResultIdentity, result: TeacherResultDetail): boolean {
  return expected.assessment_id === result.assessment_id && expected.assignment_id === result.assignment_id &&
    expected.id === result.id && expected.student_id === result.student_id &&
    expected.attempt_number === result.attempt_number;
}

export function gradingRubricKey(answer: PendingStudentAnswer): string {
  return JSON.stringify([answer.question_id, answer.question_points, answer.rubric_criteria]);
}
