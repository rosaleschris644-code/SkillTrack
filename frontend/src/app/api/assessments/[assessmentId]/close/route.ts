import { handleAssessmentAction } from "@/lib/assessments/handlers";
import {
  parseAssessmentLifecycleApiError,
  parseAssessmentLifecycleResult,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface CloseRouteContext {
  params: Promise<{ assessmentId: string }>;
}

const CLOSE_CONFLICT_STATUSES = new Set([409]);

export async function POST(request: Request, context: CloseRouteContext) {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentAction(
    request,
    `/api/assessments/${parsedId}/close/`,
    parseAssessmentLifecycleResult,
    CLOSE_CONFLICT_STATUSES,
    parseAssessmentLifecycleApiError,
  );
}
