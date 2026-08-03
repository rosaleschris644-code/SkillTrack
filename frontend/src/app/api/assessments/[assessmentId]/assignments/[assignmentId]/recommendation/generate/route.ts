import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { parseTeacherRecommendation } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";
import { validateMutationOrigin } from "@/lib/auth/origin";

interface RecommendationGenerateRouteContext {
  params: Promise<{ assessmentId: string; assignmentId: string }>;
}

// Repeated generation for the same result is a real conflict
// (`recommendation.already_exists`), not a malformed request, so its
// sanitized `{code, detail}` body passes through instead of collapsing to a
// generic 502.
const PASSTHROUGH_STATUSES = new Set([409]);

export async function POST(
  request: Request,
  context: RecommendationGenerateRouteContext,
) {
  const { assessmentId, assignmentId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedAssignmentId = parsePositiveResourceId(assignmentId);
  if (!parsedAssessmentId || !parsedAssignmentId) {
    return apiError("Not found.", 404);
  }

  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  return requestAssessmentBackend({
    path: `/api/assessments/${parsedAssessmentId}/assignments/${parsedAssignmentId}/recommendation/generate/`,
    method: "POST",
    parseSuccess: parseTeacherRecommendation,
    passthroughErrorStatuses: PASSTHROUGH_STATUSES,
  });
}
