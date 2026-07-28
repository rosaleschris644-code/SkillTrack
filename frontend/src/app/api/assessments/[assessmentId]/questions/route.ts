import {
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import {
  parseQuestionList,
  parseQuestionRecord,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface QuestionsRouteContext {
  params: Promise<{ assessmentId: string }>;
}

async function questionsPath(
  context: QuestionsRouteContext,
): Promise<string | null> {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  return parsedId ? `/api/assessments/${parsedId}/questions/` : null;
}

export async function GET(
  _request: Request,
  context: QuestionsRouteContext,
) {
  const path = await questionsPath(context);
  return path
    ? handleAssessmentGet(path, parseQuestionList)
    : apiError("Not found.", 404);
}

export async function POST(request: Request, context: QuestionsRouteContext) {
  const path = await questionsPath(context);
  return path
    ? handleAssessmentMutation(
        request,
        path,
        "POST",
        parseQuestionRecord,
      )
    : apiError("Not found.", 404);
}
