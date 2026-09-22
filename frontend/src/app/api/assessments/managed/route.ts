import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseManagedAssessmentList } from "@/lib/assessments/types";

const DJANGO_MANAGED_PATH = "/api/assessments/managed/";

export async function GET() {
  return handleAssessmentGet(DJANGO_MANAGED_PATH, parseManagedAssessmentList);
}
