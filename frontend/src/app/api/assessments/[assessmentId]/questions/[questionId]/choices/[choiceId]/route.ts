import {
  handleAssessmentDelete,
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import { parseChoiceRecord } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface ChoiceRouteContext {
  params: Promise<{
    assessmentId: string;
    questionId: string;
    choiceId: string;
  }>;
}

async function choicePath(
  context: ChoiceRouteContext,
): Promise<string | null> {
  const { assessmentId, questionId, choiceId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedQuestionId = parsePositiveResourceId(questionId);
  const parsedChoiceId = parsePositiveResourceId(choiceId);
  return parsedAssessmentId && parsedQuestionId && parsedChoiceId
    ? `/api/assessments/${parsedAssessmentId}/questions/${parsedQuestionId}/choices/${parsedChoiceId}/`
    : null;
}

export async function GET(_request: Request, context: ChoiceRouteContext) {
  const path = await choicePath(context);
  return path
    ? handleAssessmentGet(path, parseChoiceRecord)
    : apiError("Not found.", 404);
}

export async function PUT(request: Request, context: ChoiceRouteContext) {
  const path = await choicePath(context);
  return path
    ? handleAssessmentMutation(request, path, "PUT", parseChoiceRecord)
    : apiError("Not found.", 404);
}

export async function PATCH(request: Request, context: ChoiceRouteContext) {
  const path = await choicePath(context);
  return path
    ? handleAssessmentMutation(request, path, "PATCH", parseChoiceRecord)
    : apiError("Not found.", 404);
}

export async function DELETE(
  request: Request,
  context: ChoiceRouteContext,
) {
  const path = await choicePath(context);
  return path
    ? handleAssessmentDelete(request, path)
    : apiError("Not found.", 404);
}
