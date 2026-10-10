import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseEssayGradingSuggestion,
  parseEssayGradingSuggestionApiError,
} from "@/lib/assessments/types";
import {
  parsePositiveResourceId,
  readJsonObject,
} from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError } from "@/lib/auth/responses";

interface RouteContext {
  params: Promise<{
    assessmentId: string;
    submissionId: string;
    answerId: string;
  }>;
}

const DOMAIN_ERROR_STATUSES = new Set([409]);
const PROVIDER_ERROR_STATUSES = new Set([502, 503]);

export async function POST(request: Request, context: RouteContext) {
  const { assessmentId, submissionId, answerId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedSubmissionId = parsePositiveResourceId(submissionId);
  const parsedAnswerId = parsePositiveResourceId(answerId);
  if (!parsedAssessmentId || !parsedSubmissionId || !parsedAnswerId) {
    return apiError("Not found.", 404);
  }

  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) return parsedBody.error;
  if (Object.keys(parsedBody.body).length !== 0) {
    return apiError("This request does not accept fields.", 400);
  }

  return requestAssessmentBackend({
    path: `/api/assessments/${parsedAssessmentId}/submissions/${parsedSubmissionId}/answers/${parsedAnswerId}/essay-suggestion/`,
    method: "POST",
    body: {},
    parseSuccess: parseEssayGradingSuggestion,
    passthroughErrorStatuses: DOMAIN_ERROR_STATUSES,
    typedPassthroughErrorStatuses: PROVIDER_ERROR_STATUSES,
    parsePassthroughError: parseEssayGradingSuggestionApiError,
  });
}
