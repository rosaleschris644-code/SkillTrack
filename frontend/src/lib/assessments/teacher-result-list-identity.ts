import type { ResultIdentity } from "@/lib/assessments/teacher-grading-result";
import type { TeacherResultListItem } from "@/lib/assessments/types";

export function listResultIdentity(row: TeacherResultListItem): ResultIdentity {
  return {
    assessment_id: row.assessment_id,
    assignment_id: row.assignment_id,
    id: row.submission_id,
    student_id: row.student_id,
    attempt_number: row.attempt_number,
  };
}

export function resultsMatchAssessment(assessmentId: number, rows: TeacherResultListItem[]): boolean {
  const submissions = new Set<number>();
  const studentsByAssignment = new Map<number, number>();
  const assignmentsByStudent = new Map<number, number>();
  return rows.every(({ assessment_id, submission_id, assignment_id, student_id }) => {
    if (assessment_id !== assessmentId || submissions.has(submission_id)
      || ![submission_id, assignment_id, student_id].every(Number.isSafeInteger)
      || (studentsByAssignment.get(assignment_id) ?? student_id) !== student_id
      || (assignmentsByStudent.get(student_id) ?? assignment_id) !== assignment_id) return false;
    submissions.add(submission_id);
    studentsByAssignment.set(assignment_id, student_id);
    assignmentsByStudent.set(student_id, assignment_id);
    return true;
  });
}
