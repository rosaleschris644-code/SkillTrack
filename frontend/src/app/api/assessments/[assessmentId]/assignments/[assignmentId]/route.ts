import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { handleAssessmentMutation } from "@/lib/assessments/handlers";

export async function PATCH(request: Request, context: AssignmentDetailRouteContext) {
  const { assessmentId, assignmentId } = await context.params;
  const assessment = parsePositiveResourceId(assessmentId), assignment = parsePositiveResourceId(assignmentId);
  if (!assessment || !assignment) return apiError("Not found.", 404);
  return handleAssessmentMutation(request, `/api/assessments/${assessment}/assignments/${assignment}/`,
    "PATCH", (value: unknown) => value && typeof value === "object" && "updated" in value && value.updated === true ? { updated: true } : null);
}

interface AssignmentDetailRouteContext {
  params: Promise<{ assessmentId: string; assignmentId: string }>;
}

// Removing an assignment that already has a submission is a real conflict,
// not a malformed request, so its sanitized `{code, detail}` body passes
// through instead of collapsing to a generic 502. `handleAssessmentDelete`
// has no passthrough parameter, so this calls the shared backend request
// helper directly, exactly as that handler does internally.
const PASSTHROUGH_STATUSES = new Set([409]);

export async function DELETE(
  request: Request,
  context: AssignmentDetailRouteContext,
) {
  const { assessmentId, assignmentId } = await context.params;
  const parsedAssessmentId = parsePositiveResourceId(assessmentId);
  const parsedAssignmentId = parsePositiveResourceId(assignmentId);
  if (!parsedAssessmentId || !parsedAssignmentId) {
    return apiError("Not found.", 404);
  }

  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  return requestAssessmentBackend({
    path: `/api/assessments/${parsedAssessmentId}/assignments/${parsedAssignmentId}/`,
    method: "DELETE",
    expectsEmpty: true,
    passthroughErrorStatuses: PASSTHROUGH_STATUSES,
  });
}
