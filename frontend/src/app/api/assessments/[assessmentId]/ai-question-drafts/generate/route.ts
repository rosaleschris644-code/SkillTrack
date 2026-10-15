import { handleAssessmentMutation } from "@/lib/assessments/handlers";
import { parseAiGenerationGuardError, parseAiQuestionDraftGenerateResult } from "@/lib/assessments/types";
import { withGenerationRetryAfter } from "@/lib/assessments/question-generation";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface AiQuestionDraftGenerateRouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function POST(
  request: Request,
  context: AiQuestionDraftGenerateRouteContext,
) {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return withGenerationRetryAfter(handleAssessmentMutation(
    request,
    `/api/assessments/${parsedId}/ai-question-drafts/generate/`,
    "POST",
    parseAiQuestionDraftGenerateResult,
    new Set([409, 429]),
    parseAiGenerationGuardError,
  ));
}
