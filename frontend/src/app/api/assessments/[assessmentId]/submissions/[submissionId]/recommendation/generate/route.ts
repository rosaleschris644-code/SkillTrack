import { handleAssessmentAction } from "@/lib/assessments/handlers";
import { parseRecommendationApiError, parseTeacherRecommendation } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface RouteContext {
  params: Promise<{ assessmentId: string; submissionId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([409]);

export async function POST(request: Request, context: RouteContext) {
  const { assessmentId, submissionId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedSubmissionId = parsePositiveResourceId(submissionId);
  if (!parsedAssessmentId || !parsedSubmissionId) {
    return apiError("Not found.", 404);
  }
  return handleAssessmentAction(
    request,
    `/api/assessments/${parsedAssessmentId}/submissions/${parsedSubmissionId}/recommendation/generate/`,
    parseTeacherRecommendation,
    PASSTHROUGH_STATUSES,
    (value) => parseRecommendationApiError(value),
  );
}
