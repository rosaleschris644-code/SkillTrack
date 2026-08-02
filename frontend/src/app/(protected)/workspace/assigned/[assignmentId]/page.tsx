import type { Metadata } from "next";

import { StudentAssignmentDetailPage } from "@/components/assessments/student-assignment-detail-page";
import { StudentDeliveryGate } from "@/components/assessments/student-delivery-gate";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Assigned Assessment | SkillTrack",
  description: "Complete or review an assessment assigned to you.",
};

interface AssignedAssessmentRouteProps {
  params: Promise<{ assignmentId: string }>;
}

export default async function AssignedAssessmentPage({
  params,
}: AssignedAssessmentRouteProps) {
  const { assignmentId } = await params;

  return (
    <WorkspaceShell>
      <StudentDeliveryGate>
        <StudentAssignmentDetailPage
          key={assignmentId}
          assignmentId={assignmentId}
        />
      </StudentDeliveryGate>
    </WorkspaceShell>
  );
}
