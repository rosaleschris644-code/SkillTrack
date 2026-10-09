import type { Metadata } from "next";

import { AssessmentReviewPage } from "@/components/assessments/assessment-review-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "View Assessment | SkillTrack",
  description: "Review saved assessment content and its answer key.",
};

export default async function ViewAssessmentPage({
  params,
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  const { assessmentId } = await params;

  return (
    <WorkspaceShell>
      <AssessmentReviewPage
        key={assessmentId}
        assessmentId={assessmentId}
      />
    </WorkspaceShell>
  );
}
