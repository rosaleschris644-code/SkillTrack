import {
  handleAssessmentDelete,
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import { parseQuestionRecord } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface QuestionRouteContext {
  params: Promise<{ assessmentId: string; questionId: string }>;
}

async function questionPath(
  context: QuestionRouteContext,
): Promise<string | null> {
  const { assessmentId, questionId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedQuestionId = parsePositiveResourceId(questionId);
  return parsedAssessmentId && parsedQuestionId
    ? `/api/assessments/${parsedAssessmentId}/questions/${parsedQuestionId}/`
    : null;
}

export async function GET(
  _request: Request,
  context: QuestionRouteContext,
) {
  const path = await questionPath(context);
  return path
    ? handleAssessmentGet(path, parseQuestionRecord)
    : apiError("Not found.", 404);
}

export async function PUT(request: Request, context: QuestionRouteContext) {
  const path = await questionPath(context);
  return path
    ? handleAssessmentMutation(request, path, "PUT", parseQuestionRecord)
    : apiError("Not found.", 404);
}

export async function PATCH(request: Request, context: QuestionRouteContext) {
  const path = await questionPath(context);
  return path
    ? handleAssessmentMutation(request, path, "PATCH", parseQuestionRecord)
    : apiError("Not found.", 404);
}

export async function DELETE(
  request: Request,
  context: QuestionRouteContext,
) {
  const path = await questionPath(context);
  return path
    ? handleAssessmentDelete(request, path)
    : apiError("Not found.", 404);
}
