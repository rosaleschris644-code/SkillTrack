import type { Metadata } from "next";

import { StudentAssignmentListPage } from "@/components/assessments/student-assignment-list-page";
import { StudentDeliveryGate } from "@/components/assessments/student-delivery-gate";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Assigned Assessments | SkillTrack",
  description: "Assessments assigned to you by your teachers.",
};

export default function AssignedAssessmentsPage() {
  return (
    <WorkspaceShell>
      <StudentDeliveryGate>
        <StudentAssignmentListPage />
      </StudentDeliveryGate>
    </WorkspaceShell>
  );
}
