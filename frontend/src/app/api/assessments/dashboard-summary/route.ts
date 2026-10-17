import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseTeacherDashboardSummary } from "@/lib/assessments/types";

const DJANGO_DASHBOARD_SUMMARY_PATH = "/api/assessments/dashboard-summary/?include_activity_events=1";

export async function GET() {
  return handleAssessmentGet(
    DJANGO_DASHBOARD_SUMMARY_PATH,
    parseTeacherDashboardSummary,
  );
}
