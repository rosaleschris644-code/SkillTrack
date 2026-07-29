import type { Metadata } from "next";

import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { AssessmentEditPage } from "@/components/assessments/assessment-edit-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Edit Assessment Draft | SkillTrack",
  description: "Edit owned draft assessment metadata.",
};

interface EditAssessmentRouteProps {
  params: Promise<{ assessmentId: string }>;
  searchParams: Promise<{ created?: string | string[] }>;
}

export default async function EditAssessmentPage({
  params,
  searchParams,
}: EditAssessmentRouteProps) {
  const [{ assessmentId }, query] = await Promise.all([params, searchParams]);

  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <AssessmentEditPage
          key={assessmentId}
          assessmentId={assessmentId}
          created={query.created === "1"}
        />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
