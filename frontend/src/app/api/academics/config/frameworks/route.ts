import {
  buildAcademicsListPath,
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseCurriculumFrameworkList,
  parseCurriculumFrameworkRecord,
} from "@/lib/academics/types";

const DJANGO_FRAMEWORKS_PATH = "/api/academics/config/frameworks/";
const ALLOWED_PARAMS = ["include_inactive"] as const;

export async function GET(request: Request) {
  const path = buildAcademicsListPath(
    DJANGO_FRAMEWORKS_PATH,
    request.url,
    ALLOWED_PARAMS,
  );
  return handleAcademicsGet(path, parseCurriculumFrameworkList);
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_FRAMEWORKS_PATH,
    "POST",
    parseCurriculumFrameworkRecord,
  );
}
