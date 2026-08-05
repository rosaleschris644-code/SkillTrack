import {
  buildAcademicsListPath,
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseGradeLevelList,
  parseGradeLevelRecord,
} from "@/lib/academics/types";

const DJANGO_GRADE_LEVELS_PATH = "/api/academics/config/grade-levels/";
const ALLOWED_PARAMS = ["include_inactive"] as const;

export async function GET(request: Request) {
  const path = buildAcademicsListPath(
    DJANGO_GRADE_LEVELS_PATH,
    request.url,
    ALLOWED_PARAMS,
  );
  return handleAcademicsGet(path, parseGradeLevelList);
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_GRADE_LEVELS_PATH,
    "POST",
    parseGradeLevelRecord,
  );
}
