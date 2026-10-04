import type { Metadata } from "next";

import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { AssessmentResultDetailPage } from "@/components/assessments/assessment-result-detail-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { parsePositiveResourceId } from "@/lib/resource-id";

export const metadata: Metadata = {
  title: "Result Detail | SkillTrack",
  description: "Review one student's submitted assessment result.",
};

interface AssessmentResultDetailRouteProps {
  params: Promise<{ assessmentId: string; assignmentId: string }>;
  searchParams: Promise<{ submissionId?: string | string[] }>;
}

export default async function AssessmentResultDetailRoutePage({
  params,
  searchParams,
}: AssessmentResultDetailRouteProps) {
  const { assessmentId, assignmentId } = await params;
  const { submissionId } = await searchParams;
  const selectedSubmissionId =
    typeof submissionId === "string"
      ? submissionId
      : submissionId === undefined
        ? undefined
        : "";
  const normalizedSubmissionId = selectedSubmissionId === undefined
    ? undefined
    : parsePositiveResourceId(selectedSubmissionId);
  const selectionKey = normalizedSubmissionId
    ? `submission-${normalizedSubmissionId}`
    : selectedSubmissionId === undefined
      ? "official"
      : "invalid";

  return (
    <WorkspaceShell>
      <AssessmentAuthoringGate>
        <AssessmentResultDetailPage
          key={`${assessmentId}-${assignmentId}-${selectionKey}`}
          assessmentId={assessmentId}
          assignmentId={assignmentId}
          submissionId={selectedSubmissionId}
        />
      </AssessmentAuthoringGate>
    </WorkspaceShell>
  );
}
