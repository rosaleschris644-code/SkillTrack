import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError, authJsonResponse } from "@/lib/auth/responses";
import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { parsePositiveResourceId, readJsonObject } from "@/lib/assessments/validation";
import { parseClassAssignmentInput, parseClassAssignmentSummary, parseClassAssignmentApiError } from "@/lib/assessments/types";

export async function POST(request: Request, context: { params: Promise<{ assessmentId: string }> }) {
  const assessmentId = parsePositiveResourceId((await context.params).assessmentId);
  if (assessmentId === null) return apiError("Not found.", 404);
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const json = await readJsonObject(request);
  if (json.error) return json.error;
  const input = parseClassAssignmentInput(json.body);
  if (!input) return authJsonResponse({ code: "class_assignment.invalid_request",
    detail: "Provide valid classes and timezone-aware schedules." }, { status: 400 });
  return requestAssessmentBackend({
    path: `/api/assessments/${assessmentId}/class-assignments/`, method: "POST",
    body: { classes: input.classes },
    parseSuccess: (value) => parseClassAssignmentSummary(value, assessmentId, input),
    expectedSuccessStatuses: new Set([201]), passthroughErrorStatuses: new Set([400, 409]),
    parsePassthroughError: parseClassAssignmentApiError,
  });
}
