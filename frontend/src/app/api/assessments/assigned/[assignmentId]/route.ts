import { handleAssessmentGet } from "@/lib/assessments/handlers";
import {
  parseAssignmentSchedulingApiError,
  parseStudentAssessmentDetail,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface AssignmentRouteContext {
  params: Promise<{ assignmentId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([403]);

export async function GET(
  _request: Request,
  context: AssignmentRouteContext,
) {
  const { assignmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assignmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentGet(
    `/api/assessments/assigned/${parsedId}/`,
    parseStudentAssessmentDetail,
    PASSTHROUGH_STATUSES,
    parseAssignmentSchedulingApiError,
  );
}
