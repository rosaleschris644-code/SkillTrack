import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";
import { requestParentReportPdfBackend } from "@/lib/parent-portal/backend";

interface RequestPdfRouteContext {
  params: Promise<{ requestId: string }>;
}

export async function GET(
  _request: Request,
  context: RequestPdfRouteContext,
) {
  const { requestId } = await context.params;
  const parsedRequestId = parsePositiveResourceId(requestId);
  if (!parsedRequestId) {
    return apiError("Not found.", 404);
  }

  return requestParentReportPdfBackend(
    `/api/parent/requests/${parsedRequestId}/pdf/`,
  );
}
