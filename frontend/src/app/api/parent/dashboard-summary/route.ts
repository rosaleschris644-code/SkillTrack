import { handleParentPortalGet } from "@/lib/parent-portal/handlers";
import { parseParentDashboardSummary, parseParentLearnerDashboard } from "@/lib/parent-portal/types";
import { apiError } from "@/lib/auth/responses";
import { parsePositiveResourceId } from "@/lib/resource-id";

export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.getAll("student_id");
  if (ids.length) {
    const id = ids.length === 1 ? parsePositiveResourceId(ids[0]) : null;
    if (!id) return apiError("Not found.", 404);
    return handleParentPortalGet(`/api/parent/dashboard-summary/?student_id=${id}`, (value) => parseParentLearnerDashboard(value, id));
  }
  return handleParentPortalGet("/api/parent/dashboard-summary/", parseParentDashboardSummary);
}
