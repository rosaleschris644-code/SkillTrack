import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { handleAssessmentGet } from "@/lib/assessments/handlers";
import {
  parseStudentDraftApiError,
  parseStudentDraftSnapshot,
  parseStudentDraftWriteInput,
} from "@/lib/assessments/types";
import {
  parsePositiveResourceId,
  readJsonObject,
} from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError } from "@/lib/auth/responses";

interface DraftRouteContext {
  params: Promise<{ assignmentId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([400, 403, 409]);

export async function GET(_request: Request, context: DraftRouteContext) {
  const { assignmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assignmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentGet(
    `/api/assessments/assigned/${parsedId}/draft/`,
    parseStudentDraftSnapshot,
    PASSTHROUGH_STATUSES,
    parseStudentDraftApiError,
  );
}

export async function PUT(request: Request, context: DraftRouteContext) {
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
  const draft = parseStudentDraftWriteInput(parsedBody.body);
  if (!draft) {
    return apiError("The draft request is invalid.", 400);
  }

  return requestAssessmentBackend({
    path: `/api/assessments/assigned/${parsedId}/draft/`,
    method: "PUT",
    body: {
      revision: draft.revision,
      answers: draft.answers,
    },
    parseSuccess: parseStudentDraftSnapshot,
    passthroughErrorStatuses: PASSTHROUGH_STATUSES,
    parsePassthroughError: parseStudentDraftApiError,
  });
}
