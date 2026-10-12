import { handleParentPortalGet } from "@/lib/parent-portal/handlers";
import { parseParentDashboardSummary } from "@/lib/parent-portal/types";

export async function GET() {
  return handleParentPortalGet("/api/parent/dashboard-summary/", parseParentDashboardSummary);
}
