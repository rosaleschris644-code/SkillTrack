import { handleAssessmentMutation } from "@/lib/assessments/handlers";
import {
  parseStudentSubmitPassthroughError,
  parseStudentSubmissionResponse,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface SubmitRouteContext {
  params: Promise<{ assignmentId: string }>;
}

// Resubmitting an already-scored assignment is a real conflict, not a
// malformed request, so its sanitized `{code, detail}` body passes through
// instead of collapsing to a generic 502.
const PASSTHROUGH_STATUSES = new Set([403, 409]);

export async function POST(request: Request, context: SubmitRouteContext) {
  const { assignmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assignmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentMutation(
    request,
    `/api/assessments/assigned/${parsedId}/submit/`,
    "POST",
    parseStudentSubmissionResponse,
    PASSTHROUGH_STATUSES,
    parseStudentSubmitPassthroughError,
  );
}
