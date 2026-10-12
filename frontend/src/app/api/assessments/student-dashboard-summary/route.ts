import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseStudentDashboardSummary } from "@/lib/assessments/types";

const DJANGO_STUDENT_DASHBOARD_SUMMARY_PATH = "/api/assessments/student-dashboard-summary/";

export async function GET() {
  return handleAssessmentGet(
    DJANGO_STUDENT_DASHBOARD_SUMMARY_PATH,
    parseStudentDashboardSummary,
  );
}
