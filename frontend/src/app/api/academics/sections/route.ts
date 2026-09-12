import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseSectionList,
  parseSectionRecord,
} from "@/lib/academics/types";

const DJANGO_SECTIONS_PATH = "/api/academics/sections/";

export async function GET() {
  return handleAcademicsGet(DJANGO_SECTIONS_PATH, parseSectionList);
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_SECTIONS_PATH,
    "POST",
    parseSectionRecord,
  );
}
