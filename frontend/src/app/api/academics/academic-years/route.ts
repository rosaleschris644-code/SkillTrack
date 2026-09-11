import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseAcademicYearList,
  parseAcademicYearRecord,
} from "@/lib/academics/types";

const DJANGO_ACADEMIC_YEARS_PATH = "/api/academics/academic-years/";

export async function GET() {
  return handleAcademicsGet(
    DJANGO_ACADEMIC_YEARS_PATH,
    parseAcademicYearList,
  );
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_ACADEMIC_YEARS_PATH,
    "POST",
    parseAcademicYearRecord,
  );
}
