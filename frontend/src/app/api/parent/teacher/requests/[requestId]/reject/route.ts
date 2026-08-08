import { handleParentPortalAction } from "@/lib/parent-portal/handlers";
import { parseTeacherParentReportRequest } from "@/lib/parent-portal/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface RejectRouteContext {
  params: Promise<{ requestId: string }>;
}

// Same rationale as the approve route: an already-reviewed request's 409
// conflict body must pass through unchanged.
const PASSTHROUGH_STATUSES = new Set([409]);

export async function POST(request: Request, context: RejectRouteContext) {
  const { requestId } = await context.params;
  const parsedRequestId = parsePositiveResourceId(requestId);
  if (!parsedRequestId) {
    return apiError("Not found.", 404);
  }

  return handleParentPortalAction(
    request,
    `/api/parent/teacher/requests/${parsedRequestId}/reject/`,
    parseTeacherParentReportRequest,
    PASSTHROUGH_STATUSES,
  );
}
