import type { Metadata } from "next";

import { AdminUsersGate } from "@/components/admin/admin-users-gate";
import { AdminUsersPage } from "@/components/admin/admin-users-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "User Administration | SkillTrack",
  description: "Manage teacher, student, and parent accounts.",
};

export default function UsersPage() {
  return (
    <WorkspaceShell>
      <AdminUsersGate>
        <AdminUsersPage />
      </AdminUsersGate>
    </WorkspaceShell>
  );
}
