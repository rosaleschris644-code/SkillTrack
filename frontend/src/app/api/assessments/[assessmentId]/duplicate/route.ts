import { handleAssessmentEmptyBodyAction } from "@/lib/assessments/handlers";
import {
  parseAssessmentDuplicateApiError,
  parseAssessmentDuplicateResult,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface RouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (parsedId === null) return apiError("Not found.", 404);

  return handleAssessmentEmptyBodyAction(
    request,
    `/api/assessments/${parsedId}/duplicate/`,
    parseAssessmentDuplicateResult,
    new Set([400, 404, 409]),
    parseAssessmentDuplicateApiError,
    new Set([201]),
  );
}
