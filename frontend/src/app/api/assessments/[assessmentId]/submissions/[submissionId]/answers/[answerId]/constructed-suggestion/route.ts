import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { parseConstructedGradingSuggestion, parseConstructedGradingSuggestionError } from "@/lib/assessments/types";
import { parsePositiveResourceId, readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError } from "@/lib/auth/responses";

export async function POST(request: Request, context: {
  params: Promise<{ assessmentId: string; submissionId: string; answerId: string }>;
}) {
  const { assessmentId, submissionId, answerId } = await context.params;
  const assessment = parsePositiveResourceId(assessmentId);
  const submission = parsePositiveResourceId(submissionId);
  const answer = parsePositiveResourceId(answerId);
  if (!assessment || !submission || !answer) return apiError("Not found.", 404);
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const parsed = await readJsonObject(request);
  if (parsed.error) return parsed.error;
  if (Object.keys(parsed.body).length) return apiError("This request does not accept fields.", 400);
  return requestAssessmentBackend({
    path: `/api/assessments/${assessment}/submissions/${submission}/answers/${answer}/constructed-suggestion/`,
    method: "POST",
    body: {},
    parseSuccess: parseConstructedGradingSuggestion,
    passthroughErrorStatuses: new Set([409]),
    typedPassthroughErrorStatuses: new Set([503]),
    parsePassthroughError: parseConstructedGradingSuggestionError,
  });
}
