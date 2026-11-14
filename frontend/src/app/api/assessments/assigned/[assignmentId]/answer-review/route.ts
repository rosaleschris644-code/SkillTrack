import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseAnswerReview } from "@/lib/assessments/answer-review";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

export async function GET(_request: Request, context: { params: Promise<{ assignmentId: string }> }) {
  const id = parsePositiveResourceId((await context.params).assignmentId);
  return id ? handleAssessmentGet(`/api/assessments/assigned/${id}/answer-review/`, (value) => parseAnswerReview(value, id))
    : apiError("Not found.", 404);
}
