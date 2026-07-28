import {
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import {
  parseChoiceList,
  parseChoiceRecord,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface ChoicesRouteContext {
  params: Promise<{ assessmentId: string; questionId: string }>;
}

async function choicesPath(
  context: ChoicesRouteContext,
): Promise<string | null> {
  const { assessmentId, questionId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedQuestionId = parsePositiveResourceId(questionId);
  return parsedAssessmentId && parsedQuestionId
    ? `/api/assessments/${parsedAssessmentId}/questions/${parsedQuestionId}/choices/`
    : null;
}

export async function GET(
  _request: Request,
  context: ChoicesRouteContext,
) {
  const path = await choicesPath(context);
  return path
    ? handleAssessmentGet(path, parseChoiceList)
    : apiError("Not found.", 404);
}

export async function POST(request: Request, context: ChoicesRouteContext) {
  const path = await choicesPath(context);
  return path
    ? handleAssessmentMutation(request, path, "POST", parseChoiceRecord)
    : apiError("Not found.", 404);
}
