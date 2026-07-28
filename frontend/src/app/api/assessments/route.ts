import {
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import {
  parseAssessmentDetail,
  parseAssessmentList,
} from "@/lib/assessments/types";

const DJANGO_COLLECTION_PATH = "/api/assessments/";

export async function GET() {
  return handleAssessmentGet(DJANGO_COLLECTION_PATH, parseAssessmentList);
}

export async function POST(request: Request) {
  return handleAssessmentMutation(
    request,
    DJANGO_COLLECTION_PATH,
    "POST",
    parseAssessmentDetail,
  );
}
