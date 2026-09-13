import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseTeacherClassAssignmentList,
  parseTeacherClassAssignmentRecord,
} from "@/lib/academics/types";

const DJANGO_ASSIGNMENTS_PATH =
  "/api/academics/teacher-class-assignments/";

export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const teachingClassValues = incoming.getAll("teaching_class");
  const query = new URLSearchParams();
  for (const value of teachingClassValues) {
    query.append("teaching_class", value);
  }
  const queryString = query.toString();
  const path = queryString
    ? `${DJANGO_ASSIGNMENTS_PATH}?${queryString}`
    : DJANGO_ASSIGNMENTS_PATH;
  return handleAcademicsGet(path, parseTeacherClassAssignmentList);
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_ASSIGNMENTS_PATH,
    "POST",
    parseTeacherClassAssignmentRecord,
  );
}
