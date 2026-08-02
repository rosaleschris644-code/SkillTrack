import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseStudentAssignmentList } from "@/lib/assessments/types";

const DJANGO_ASSIGNED_PATH = "/api/assessments/assigned/";

export async function GET() {
  return handleAssessmentGet(DJANGO_ASSIGNED_PATH, parseStudentAssignmentList);
}
