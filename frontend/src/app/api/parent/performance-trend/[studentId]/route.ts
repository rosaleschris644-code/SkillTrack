import { handleParentPortalGet } from "@/lib/parent-portal/handlers";
import { parseParentPerformanceTrend } from "@/lib/parent-portal/types";
import { parsePositiveResourceId } from "@/lib/resource-id";
import { apiError } from "@/lib/auth/responses";

export async function GET(
  _request: Request,
  context: { params: Promise<{ studentId: string }> },
) {
  const { studentId } = await context.params;
  const parsedId = parsePositiveResourceId(studentId);
  if (!parsedId) return apiError("Not found.", 404);
  return handleParentPortalGet(
    `/api/parent/performance-trend/${parsedId}/`, parseParentPerformanceTrend,
  );
}
