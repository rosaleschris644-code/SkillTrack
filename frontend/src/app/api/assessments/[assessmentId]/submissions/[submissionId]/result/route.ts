import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseTeacherResultDetail } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface RouteContext {
  params: Promise<{ assessmentId: string; submissionId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { assessmentId, submissionId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedSubmissionId = parsePositiveResourceId(submissionId);
  if (!parsedAssessmentId || !parsedSubmissionId) {
    return apiError("Not found.", 404);
  }
  return handleAssessmentGet(
    `/api/assessments/${parsedAssessmentId}/submissions/${parsedSubmissionId}/result/`,
    parseTeacherResultDetail,
  );
}
