import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseTeacherResultDetail } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface ResultDetailRouteContext {
  params: Promise<{ assessmentId: string; assignmentId: string }>;
}

export async function GET(
  _request: Request,
  context: ResultDetailRouteContext,
) {
  const { assessmentId, assignmentId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedAssignmentId = parsePositiveResourceId(assignmentId);
  if (!parsedAssessmentId || !parsedAssignmentId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentGet(
    `/api/assessments/${parsedAssessmentId}/assignments/${parsedAssignmentId}/result/`,
    parseTeacherResultDetail,
  );
}
