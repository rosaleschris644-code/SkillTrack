import type { Metadata } from "next";

import { SchoolSetupGate } from "@/components/academics/school-setup-gate";
import { SchoolSetupPage } from "@/components/academics/school-setup-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "School Setup | SkillTrack",
  description: "Manage School Years and school structure.",
};

export default function SchoolSetupRoutePage() {
  return (
    <WorkspaceShell>
      <SchoolSetupGate>
        <SchoolSetupPage />
      </SchoolSetupGate>
    </WorkspaceShell>
  );
}
