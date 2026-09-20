import type { Metadata } from "next";

import { AdminParentLearnerLinksPage } from "@/components/admin/admin-parent-learner-links-page";
import { AdminUsersGate } from "@/components/admin/admin-users-gate";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Parent & Learner Links | SkillTrack",
  description: "Manage school-verified Parent and Learner relationships.",
};

export default function ParentLearnerLinksPage() {
  return (
    <WorkspaceShell>
      <AdminUsersGate>
        <AdminParentLearnerLinksPage />
      </AdminUsersGate>
    </WorkspaceShell>
  );
}
