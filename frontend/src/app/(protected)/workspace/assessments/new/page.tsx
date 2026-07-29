import type { Metadata } from "next";

import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { AssessmentCreatePage } from "@/components/assessments/assessment-create-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Create Assessment Draft | SkillTrack",
  description: "Create owned draft assessment metadata.",
};

export default function NewAssessmentPage() {
  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <AssessmentCreatePage />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
