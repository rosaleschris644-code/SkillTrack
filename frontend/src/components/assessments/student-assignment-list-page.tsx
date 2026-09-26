"use client";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { StudentAssignmentList } from "@/components/assessments/student-assignment-list";

export function StudentAssignmentListPage() {
  return (
    <AssessmentPageShell
      eyebrow="Assigned assessments"
      title="Your assigned assessments"
      description="Complete assigned assessments and review submitted results."
      backHref="/workspace"
      backLabel="Back to dashboard"
      compactHeader
    >
      <StudentAssignmentList />
    </AssessmentPageShell>
  );
}
