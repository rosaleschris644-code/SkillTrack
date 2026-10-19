import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { parseAiQuestionBatchInput, parseAiQuestionBatchResult, parseAiQuestionBatchError } from "@/lib/assessments/types";
import { parsePositiveResourceId, readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError } from "@/lib/auth/responses";

export async function POST(request: Request, context: { params: Promise<{ assessmentId: string }> }) {
  const assessmentId = parsePositiveResourceId((await context.params).assessmentId);
  if (!assessmentId) return apiError("Not found.", 404);
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const json = await readJsonObject(request);
  if (json.error) return json.error;
  const input = parseAiQuestionBatchInput(json.body);
  if (!input) return apiError("Provide one to three valid reviewed questions and an operation UUID.", 400);
  return requestAssessmentBackend({
    path: `/api/assessments/${assessmentId}/ai-question-drafts/approve-batch/`, method: "POST",
    body: { operation_id: input.operation_id, drafts: input.drafts },
    parseSuccess: (value) => parseAiQuestionBatchResult(value, assessmentId, input),
    expectedSuccessStatuses: new Set([200, 201]), passthroughErrorStatuses: new Set([400, 409]),
    parsePassthroughError: parseAiQuestionBatchError,
  });
}
