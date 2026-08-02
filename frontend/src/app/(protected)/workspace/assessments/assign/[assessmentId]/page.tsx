import type { Metadata } from "next";

import { AssessmentAssignmentDetailPage } from "@/components/assessments/assessment-assignment-detail-page";
import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Manage Assignments | SkillTrack",
  description: "Manage which students are assigned to an assessment.",
};

interface AssignAssessmentRouteProps {
  params: Promise<{ assessmentId: string }>;
}

export default async function AssignAssessmentPage({
  params,
}: AssignAssessmentRouteProps) {
  const { assessmentId } = await params;

  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <AssessmentAssignmentDetailPage
          key={assessmentId}
          assessmentId={assessmentId}
        />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
