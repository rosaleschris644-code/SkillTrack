import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseAssignableAssessmentList } from "@/lib/assessments/types";

const DJANGO_ASSIGNABLE_PATH = "/api/assessments/assignable/";

export async function GET() {
  return handleAssessmentGet(
    DJANGO_ASSIGNABLE_PATH,
    parseAssignableAssessmentList,
  );
}
