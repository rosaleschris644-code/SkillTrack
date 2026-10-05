import type { Metadata } from "next";

import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { QuestionBankPage } from "@/components/assessments/question-bank-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Question Bank | SkillTrack",
  description: "Create and manage reusable assessment questions.",
};

export default function QuestionBankRoute() {
  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <QuestionBankPage />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
