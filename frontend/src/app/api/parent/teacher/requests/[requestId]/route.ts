import { handleParentPortalGet } from "@/lib/parent-portal/handlers";
import { parseTeacherParentReportRequest } from "@/lib/parent-portal/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface TeacherRequestDetailRouteContext {
  params: Promise<{ requestId: string }>;
}

export async function GET(
  _request: Request,
  context: TeacherRequestDetailRouteContext,
) {
  const { requestId } = await context.params;
  const parsedRequestId = parsePositiveResourceId(requestId);
  if (!parsedRequestId) {
    return apiError("Not found.", 404);
  }

  return handleParentPortalGet(
    `/api/parent/teacher/requests/${parsedRequestId}/`,
    parseTeacherParentReportRequest,
  );
}
