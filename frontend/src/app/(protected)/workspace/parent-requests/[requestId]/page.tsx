import type { Metadata } from "next";

import { TeacherParentRequestDetailPage } from "@/components/parent-portal/teacher-parent-request-detail-page";
import { TeacherParentRequestsGate } from "@/components/parent-portal/teacher-parent-requests-gate";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Parent Request | SkillTrack",
  description: "Approve or reject a parent's report request.",
};

interface ParentRequestRouteProps {
  params: Promise<{ requestId: string }>;
}

export default async function ParentRequestPage({
  params,
}: ParentRequestRouteProps) {
  const { requestId } = await params;

  return (
    <WorkspaceShell>
      <TeacherParentRequestsGate>
        <TeacherParentRequestDetailPage
          key={requestId}
          requestId={requestId}
        />
      </TeacherParentRequestsGate>
    </WorkspaceShell>
  );
}
