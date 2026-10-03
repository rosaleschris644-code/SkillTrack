import { handleAssessmentEmptyBodyAction } from "@/lib/assessments/handlers";
import {
  parseRetakeGrantApiError,
  parseRetakeGrantRecord,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface RetakeGrantRouteContext {
  params: Promise<{ assessmentId: string; assignmentId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([409]);

export async function POST(
  request: Request,
  context: RetakeGrantRouteContext,
) {
  const { assessmentId, assignmentId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedAssignmentId = parsePositiveResourceId(assignmentId);
  if (!parsedAssessmentId || !parsedAssignmentId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentEmptyBodyAction(
    request,
    `/api/assessments/${parsedAssessmentId}/assignments/${parsedAssignmentId}/grant-retake/`,
    parseRetakeGrantRecord,
    PASSTHROUGH_STATUSES,
    parseRetakeGrantApiError,
  );
}
