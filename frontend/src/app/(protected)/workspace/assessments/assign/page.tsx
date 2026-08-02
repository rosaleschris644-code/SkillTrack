import type { Metadata } from "next";

import { AssessmentAssignListPage } from "@/components/assessments/assessment-assign-list-page";
import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Assign Students | SkillTrack",
  description: "Assign students to your published assessments.",
};

export default function AssessmentAssignPage() {
  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <AssessmentAssignListPage />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
