import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseGradingApiError,
  parseTeacherGradingInput,
  parseTeacherResultDetail,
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

const PASSTHROUGH_STATUSES = new Set([409]);

export async function PATCH(request: Request, context: RouteContext) {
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
  const grading = parseTeacherGradingInput(parsedBody.body);
  if (!grading) {
    return apiError("The grading request is invalid.", 400);
  }

  return requestAssessmentBackend({
    path: `/api/assessments/${parsedAssessmentId}/submissions/${parsedSubmissionId}/answers/${parsedAnswerId}/review/`,
    method: "PATCH",
    body: { ...grading },
    parseSuccess: parseTeacherResultDetail,
    passthroughErrorStatuses: PASSTHROUGH_STATUSES,
    parsePassthroughError: parseGradingApiError,
  });
}
