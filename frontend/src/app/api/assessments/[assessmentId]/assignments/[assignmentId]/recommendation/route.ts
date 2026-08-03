import {
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import { parseTeacherRecommendation } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface RecommendationRouteContext {
  params: Promise<{ assessmentId: string; assignmentId: string }>;
}

// An already-reviewed (APPROVED/REJECTED) recommendation rejecting a second
// review action is a real conflict (`recommendation.invalid_transition`),
// not a malformed request, so its sanitized `{code, detail}` body passes
// through instead of collapsing to a generic 502.
const PASSTHROUGH_STATUSES = new Set([409]);

async function recommendationPath(
  context: RecommendationRouteContext,
): Promise<string | null> {
  const { assessmentId, assignmentId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedAssignmentId = parsePositiveResourceId(assignmentId);
  return parsedAssessmentId && parsedAssignmentId
    ? `/api/assessments/${parsedAssessmentId}/assignments/${parsedAssignmentId}/recommendation/`
    : null;
}

export async function GET(
  _request: Request,
  context: RecommendationRouteContext,
) {
  const path = await recommendationPath(context);
  return path
    ? handleAssessmentGet(path, parseTeacherRecommendation)
    : apiError("Not found.", 404);
}

export async function PATCH(
  request: Request,
  context: RecommendationRouteContext,
) {
  const path = await recommendationPath(context);
  return path
    ? handleAssessmentMutation(
        request,
        path,
        "PATCH",
        parseTeacherRecommendation,
        PASSTHROUGH_STATUSES,
      )
    : apiError("Not found.", 404);
}
