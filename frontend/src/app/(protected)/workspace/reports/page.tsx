import type { Metadata } from "next";

import { ParentReportsGate } from "@/components/parent-portal/parent-reports-gate";
import { ParentReportsListPage } from "@/components/parent-portal/parent-reports-list-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Reports | SkillTrack",
  description: "Request and review teacher-approved learner reports.",
};

export default function ReportsPage() {
  return (
    <WorkspaceShell>
      <ParentReportsGate>
        <ParentReportsListPage />
      </ParentReportsGate>
    </WorkspaceShell>
  );
}
