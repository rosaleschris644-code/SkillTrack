import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseAdminDashboardSummary } from "@/lib/academics/types";

const DJANGO_ADMIN_DASHBOARD_SUMMARY_PATH =
  "/api/academics/admin-dashboard-summary/";

export async function GET() {
  return handleAcademicsGet(
    DJANGO_ADMIN_DASHBOARD_SUMMARY_PATH,
    parseAdminDashboardSummary,
  );
}
