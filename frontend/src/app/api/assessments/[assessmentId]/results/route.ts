import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseTeacherResultList } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface ResultsRouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function GET(
  _request: Request,
  context: ResultsRouteContext,
) {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentGet(
    `/api/assessments/${parsedId}/results/`,
    parseTeacherResultList,
  );
}
