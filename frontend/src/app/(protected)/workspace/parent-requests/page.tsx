import type { Metadata } from "next";

import { TeacherParentRequestsGate } from "@/components/parent-portal/teacher-parent-requests-gate";
import { TeacherParentRequestsListPage } from "@/components/parent-portal/teacher-parent-requests-list-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Parent Requests | SkillTrack",
  description: "Review parent requests for your assessment results.",
};

export default function ParentRequestsPage() {
  return (
    <WorkspaceShell>
      <TeacherParentRequestsGate>
        <TeacherParentRequestsListPage />
      </TeacherParentRequestsGate>
    </WorkspaceShell>
  );
}
