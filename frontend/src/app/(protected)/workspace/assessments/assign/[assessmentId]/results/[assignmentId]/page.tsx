import type { Metadata } from "next";

import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { AssessmentResultDetailPage } from "@/components/assessments/assessment-result-detail-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Result Detail | SkillTrack",
  description: "Review one student's submitted assessment result.",
};

interface AssessmentResultDetailRouteProps {
  params: Promise<{ assessmentId: string; assignmentId: string }>;
}

export default async function AssessmentResultDetailRoutePage({
  params,
}: AssessmentResultDetailRouteProps) {
  const { assessmentId, assignmentId } = await params;

  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <AssessmentResultDetailPage
          key={`${assessmentId}-${assignmentId}`}
          assessmentId={assessmentId}
          assignmentId={assignmentId}
        />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
