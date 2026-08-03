import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseStudentRecommendation } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface StudentRecommendationRouteContext {
  params: Promise<{ assignmentId: string }>;
}

export async function GET(
  _request: Request,
  context: StudentRecommendationRouteContext,
) {
  const { assignmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assignmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentGet(
    `/api/assessments/assigned/${parsedId}/recommendation/`,
    parseStudentRecommendation,
  );
}
