import { handleParentPortalAction } from "@/lib/parent-portal/handlers";
import { parseTeacherParentReportRequest } from "@/lib/parent-portal/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface ApproveRouteContext {
  params: Promise<{ requestId: string }>;
}

// An already-reviewed request rejecting a second review action is a real
// conflict (`parent_report_request.invalid_transition`), not a malformed
// request, so its sanitized `{code, detail}` body passes through instead of
// collapsing to a generic 502.
const PASSTHROUGH_STATUSES = new Set([409]);

export async function POST(request: Request, context: ApproveRouteContext) {
  const { requestId } = await context.params;
  const parsedRequestId = parsePositiveResourceId(requestId);
  if (!parsedRequestId) {
    return apiError("Not found.", 404);
  }

  return handleParentPortalAction(
    request,
    `/api/parent/teacher/requests/${parsedRequestId}/approve/`,
    parseTeacherParentReportRequest,
    PASSTHROUGH_STATUSES,
  );
}
