import type { Metadata } from "next";

import { ParentReportDetailPage } from "@/components/parent-portal/parent-report-detail-page";
import { ParentReportsGate } from "@/components/parent-portal/parent-reports-gate";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Report Request | SkillTrack",
  description: "Review the status of a learner report request.",
};

interface ReportRequestRouteProps {
  params: Promise<{ requestId: string }>;
}

export default async function ReportRequestPage({
  params,
}: ReportRequestRouteProps) {
  const { requestId } = await params;

  return (
    <WorkspaceShell>
      <ParentReportsGate>
        <ParentReportDetailPage key={requestId} requestId={requestId} />
      </ParentReportsGate>
    </WorkspaceShell>
  );
}
