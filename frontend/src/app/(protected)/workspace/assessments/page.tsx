import type { Metadata } from "next";

import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { AssessmentListPage } from "@/components/assessments/assessment-list-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Assessment Drafts | SkillTrack",
  description: "Owned draft assessment metadata authoring.",
};

export default function AssessmentsPage() {
  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <AssessmentListPage />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
