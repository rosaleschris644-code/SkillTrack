import {
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import {
  parseTeacherAssignmentList,
  parseTeacherAssignmentListItem,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface AssignmentsRouteContext {
  params: Promise<{ assessmentId: string }>;
}

// Duplicate assignment is a real conflict, not a malformed request, so its
// sanitized `{code, detail}` body passes through instead of collapsing to a
// generic 502.
const PASSTHROUGH_STATUSES = new Set([409]);

async function assignmentsPath(
  context: AssignmentsRouteContext,
): Promise<string | null> {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  return parsedId ? `/api/assessments/${parsedId}/assignments/` : null;
}

export async function GET(
  _request: Request,
  context: AssignmentsRouteContext,
) {
  const path = await assignmentsPath(context);
  return path
    ? handleAssessmentGet(path, parseTeacherAssignmentList)
    : apiError("Not found.", 404);
}

export async function POST(
  request: Request,
  context: AssignmentsRouteContext,
) {
  const path = await assignmentsPath(context);
  return path
    ? handleAssessmentMutation(
        request,
        path,
        "POST",
        parseTeacherAssignmentListItem,
        PASSTHROUGH_STATUSES,
      )
    : apiError("Not found.", 404);
}
