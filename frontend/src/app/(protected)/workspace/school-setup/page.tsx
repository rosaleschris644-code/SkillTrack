import type { Metadata } from "next";

import { SchoolSetupGate } from "@/components/academics/school-setup-gate";
import { SchoolYearsPage } from "@/components/academics/school-years-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "School Setup | SkillTrack",
  description: "Manage School Years and school structure.",
};

export default function SchoolSetupPage() {
  return (
    <WorkspaceShell>
      <SchoolSetupGate>
        <SchoolYearsPage />
      </SchoolSetupGate>
    </WorkspaceShell>
  );
}
