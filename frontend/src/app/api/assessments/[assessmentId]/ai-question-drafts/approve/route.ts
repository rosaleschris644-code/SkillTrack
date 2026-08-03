import { handleAssessmentMutation } from "@/lib/assessments/handlers";
import { parseQuestionRecord } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface AiQuestionDraftApproveRouteContext {
  params: Promise<{ assessmentId: string }>;
}

// A conflicting approval (an extremely unlikely position/constraint race)
// reports a safe {code, detail} body at 409; every other AI-draft failure
// status is already handled safely by the shared backend request helper's
// defaults (400 bodies always pass through; 403/404/5xx already have safe
// generic fallbacks on the client).
const AI_QUESTION_DRAFT_APPROVE_PASSTHROUGH_STATUSES = new Set([409]);

export async function POST(
  request: Request,
  context: AiQuestionDraftApproveRouteContext,
) {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentMutation(
    request,
    `/api/assessments/${parsedId}/ai-question-drafts/approve/`,
    "POST",
    parseQuestionRecord,
    AI_QUESTION_DRAFT_APPROVE_PASSTHROUGH_STATUSES,
  );
}
