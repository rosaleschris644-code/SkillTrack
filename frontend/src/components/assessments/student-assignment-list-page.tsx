"use client";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { StudentAssignmentList } from "@/components/assessments/student-assignment-list";

export function StudentAssignmentListPage() {
  return (
    <AssessmentPageShell
      eyebrow="Assigned assessments"
      title="Your assigned assessments"
      description="Complete the assessments your teachers have assigned to you, and review the ones you have already submitted."
      backHref="/workspace"
      backLabel="Back to workspace"
    >
      <StudentAssignmentList />
    </AssessmentPageShell>
  );
}
