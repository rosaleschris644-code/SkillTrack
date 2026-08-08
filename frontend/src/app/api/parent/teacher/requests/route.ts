import { handleParentPortalGet } from "@/lib/parent-portal/handlers";
import { parseTeacherParentReportRequestList } from "@/lib/parent-portal/types";

const DJANGO_TEACHER_REQUESTS_PATH = "/api/parent/teacher/requests/";

export async function GET() {
  return handleParentPortalGet(
    DJANGO_TEACHER_REQUESTS_PATH,
    parseTeacherParentReportRequestList,
  );
}
