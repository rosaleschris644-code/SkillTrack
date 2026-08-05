import type { Metadata } from "next";

import { CurriculumConfigGate } from "@/components/academics/curriculum-config-gate";
import { CurriculumConfigPage } from "@/components/academics/curriculum-config-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Curriculum Configuration | SkillTrack",
  description: "Administrator view of the configured academic structure.",
};

export default function CurriculumPage() {
  return (
    <WorkspaceShell>
      <CurriculumConfigGate>
        <CurriculumConfigPage />
      </CurriculumConfigGate>
    </WorkspaceShell>
  );
}
