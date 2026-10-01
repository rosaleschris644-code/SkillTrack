import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseStudentAssessmentStartApiError,
  parseStudentAssessmentTiming,
} from "@/lib/assessments/types";
import {
  parsePositiveResourceId,
  readJsonObject,
} from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError } from "@/lib/auth/responses";

interface StartRouteContext {
  params: Promise<{ assignmentId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([400, 403, 409]);

export async function POST(request: Request, context: StartRouteContext) {
  const { assignmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assignmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) {
    return parsedBody.error;
  }
  if (Object.keys(parsedBody.body).length !== 0) {
    return apiError("The start request is invalid.", 400);
  }

  return requestAssessmentBackend({
    path: `/api/assessments/assigned/${parsedId}/start/`,
    method: "POST",
    body: {},
    parseSuccess: parseStudentAssessmentTiming,
    passthroughErrorStatuses: PASSTHROUGH_STATUSES,
    parsePassthroughError: parseStudentAssessmentStartApiError,
  });
}
