import type { Metadata } from "next";

import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { AssessmentResultsListPage } from "@/components/assessments/assessment-results-list-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Assessment Results | SkillTrack",
  description: "Review submitted student results for this assessment.",
};

interface AssessmentResultsRouteProps {
  params: Promise<{ assessmentId: string }>;
}

export default async function AssessmentResultsPage({
  params,
}: AssessmentResultsRouteProps) {
  const { assessmentId } = await params;

  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <AssessmentResultsListPage
          key={assessmentId}
          assessmentId={assessmentId}
        />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
