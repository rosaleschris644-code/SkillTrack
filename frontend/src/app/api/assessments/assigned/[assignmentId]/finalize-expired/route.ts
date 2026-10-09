import { handleAssessmentEmptyBodyAction } from "@/lib/assessments/handlers";
import {
  parseStudentSubmissionResponse,
  parseStudentTimeoutFinalizationApiError,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface FinalizeRouteContext {
  params: Promise<{ assignmentId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([400, 403, 409]);

export async function POST(request: Request, context: FinalizeRouteContext) {
  const { assignmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assignmentId);
  if (!parsedId) return apiError("Not found.", 404);

  return handleAssessmentEmptyBodyAction(
    request,
    `/api/assessments/assigned/${parsedId}/finalize-expired/`,
    parseStudentSubmissionResponse,
    PASSTHROUGH_STATUSES,
    parseStudentTimeoutFinalizationApiError,
  );
}
