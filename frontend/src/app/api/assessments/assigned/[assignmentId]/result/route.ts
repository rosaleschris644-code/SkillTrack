import { handleAssessmentGet } from "@/lib/assessments/handlers";
import {
  parseStudentResultPassthroughError,
  parseSubmissionResult,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface ResultRouteContext {
  params: Promise<{ assignmentId: string }>;
}

// Exact safe domain errors distinguish an unsubmitted assignment (404) and a
// submitted result that the teacher has not released yet (409). Other 404/409
// bodies still collapse to the generic client-safe error.
const PASSTHROUGH_STATUSES = new Set([404, 409]);

export async function GET(
  _request: Request,
  context: ResultRouteContext,
) {
  const { assignmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assignmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentGet(
    `/api/assessments/assigned/${parsedId}/result/`,
    parseSubmissionResult,
    PASSTHROUGH_STATUSES,
    parseStudentResultPassthroughError,
  );
}
