import type { Metadata } from "next";

import { AdminBulkImportPage } from "@/components/admin/admin-bulk-import-page";
import { AdminUsersGate } from "@/components/admin/admin-users-gate";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Import Users | SkillTrack",
  description: "Import student rosters, teachers, or parents and guardians.",
};

export default function ImportUsersPage() {
  return (
    <WorkspaceShell>
      <AdminUsersGate>
        <AdminBulkImportPage />
      </AdminUsersGate>
    </WorkspaceShell>
  );
}
