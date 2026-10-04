import {
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import { parseRecommendationApiError, parseTeacherRecommendation } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface RouteContext {
  params: Promise<{ assessmentId: string; submissionId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([409]);

async function pathFor(context: RouteContext): Promise<string | null> {
  const { assessmentId, submissionId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedSubmissionId = parsePositiveResourceId(submissionId);
  return parsedAssessmentId && parsedSubmissionId
    ? `/api/assessments/${parsedAssessmentId}/submissions/${parsedSubmissionId}/recommendation/`
    : null;
}

export async function GET(_request: Request, context: RouteContext) {
  const path = await pathFor(context);
  return path
    ? handleAssessmentGet(path, parseTeacherRecommendation)
    : apiError("Not found.", 404);
}

export async function PATCH(request: Request, context: RouteContext) {
  const path = await pathFor(context);
  return path
    ? handleAssessmentMutation(
        request,
        path,
        "PATCH",
        parseTeacherRecommendation,
        PASSTHROUGH_STATUSES,
        (value) => parseRecommendationApiError(value),
      )
    : apiError("Not found.", 404);
}
