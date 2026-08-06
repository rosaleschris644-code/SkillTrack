import {
  buildAcademicsListPath,
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import { parseSubjectList, parseSubjectRecord } from "@/lib/academics/types";

const DJANGO_SUBJECTS_PATH = "/api/academics/config/subjects/";
const ALLOWED_PARAMS = ["include_inactive"] as const;

export async function GET(request: Request) {
  const path = buildAcademicsListPath(
    DJANGO_SUBJECTS_PATH,
    request.url,
    ALLOWED_PARAMS,
  );
  return handleAcademicsGet(path, parseSubjectList);
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_SUBJECTS_PATH,
    "POST",
    parseSubjectRecord,
  );
}
