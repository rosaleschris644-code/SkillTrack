import { handleAssessmentMutation } from "@/lib/assessments/handlers";
import {
  parseGradingApiError,
  parseTeacherResultDetail,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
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

  return handleAssessmentMutation(
    request,
    `/api/assessments/${parsedAssessmentId}/submissions/${parsedSubmissionId}/answers/${parsedAnswerId}/review/`,
    "PATCH",
    parseTeacherResultDetail,
    PASSTHROUGH_STATUSES,
    parseGradingApiError,
  );
}
