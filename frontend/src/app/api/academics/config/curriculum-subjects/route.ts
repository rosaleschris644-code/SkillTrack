import {
  buildAcademicsListPath,
  handleAcademicsGet,
} from "@/lib/academics/handlers";
import { parseCurriculumSubjectList } from "@/lib/academics/types";

const DJANGO_CURRICULUM_SUBJECTS_PATH =
  "/api/academics/config/curriculum-subjects/";
const ALLOWED_PARAMS = [
  "include_inactive",
  "framework",
  "grade_level",
  "subject",
  "course_type",
  "track",
] as const;

export async function GET(request: Request) {
  const path = buildAcademicsListPath(
    DJANGO_CURRICULUM_SUBJECTS_PATH,
    request.url,
    ALLOWED_PARAMS,
  );
  return handleAcademicsGet(path, parseCurriculumSubjectList);
}
