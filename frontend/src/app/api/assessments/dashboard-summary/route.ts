import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseTeacherDashboardSummary } from "@/lib/assessments/types";

const DJANGO_DASHBOARD_SUMMARY_PATH = "/api/assessments/dashboard-summary/";

export async function GET() {
  return handleAssessmentGet(
    DJANGO_DASHBOARD_SUMMARY_PATH,
    parseTeacherDashboardSummary,
  );
}
