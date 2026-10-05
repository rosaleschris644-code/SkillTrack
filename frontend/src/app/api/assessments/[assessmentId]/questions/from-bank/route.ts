import { handleAddQuestionFromBank } from "@/lib/assessments/question-bank-handlers";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface AddQuestionFromBankRouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function POST(
  request: Request,
  context: AddQuestionFromBankRouteContext,
) {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  return parsedId
    ? handleAddQuestionFromBank(request, parsedId)
    : apiError("Not found.", 404);
}
