import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseStudentEnrollmentList,
  parseStudentEnrollmentRecord,
} from "@/lib/academics/types";

const DJANGO_ENROLLMENTS_PATH = "/api/academics/student-enrollments/";

export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const value of incoming.getAll("section")) {
    query.append("section", value);
  }
  const queryString = query.toString();
  const path = queryString
    ? `${DJANGO_ENROLLMENTS_PATH}?${queryString}`
    : DJANGO_ENROLLMENTS_PATH;
  return handleAcademicsGet(path, parseStudentEnrollmentList);
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_ENROLLMENTS_PATH,
    "POST",
    parseStudentEnrollmentRecord,
  );
}
