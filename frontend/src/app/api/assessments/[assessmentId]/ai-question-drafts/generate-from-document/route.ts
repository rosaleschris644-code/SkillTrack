import { handleDocumentQuestionDraftGeneration } from "@/lib/assessments/document-question-drafts";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface DocumentQuestionDraftRouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function POST(
  request: Request,
  context: DocumentQuestionDraftRouteContext,
) {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleDocumentQuestionDraftGeneration(request, parsedId);
}
