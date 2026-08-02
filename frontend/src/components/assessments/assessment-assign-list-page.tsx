"use client";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { AssessmentAssignList } from "@/components/assessments/assessment-assign-list";

export function AssessmentAssignListPage() {
  return (
    <AssessmentPageShell
      eyebrow="Student assignment"
      title="Assign students to assessments"
      description="Choose one of your own published assessments to manage which students are assigned to complete it."
      backHref="/workspace/assessments"
      backLabel="Back to assessment drafts"
    >
      <AssessmentAssignList />
    </AssessmentPageShell>
  );
}
