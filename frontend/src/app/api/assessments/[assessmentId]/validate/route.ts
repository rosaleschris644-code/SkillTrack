import { handleAssessmentAction } from "@/lib/assessments/handlers";
import { parseAssessmentValidationReport } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface ValidationRouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function POST(request: Request, context: ValidationRouteContext) {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentAction(
    request,
    `/api/assessments/${parsedId}/validate/`,
    parseAssessmentValidationReport,
  );
}
