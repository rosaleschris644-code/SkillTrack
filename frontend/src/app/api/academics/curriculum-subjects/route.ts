import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseCurriculumSubjectList } from "@/lib/academics/types";

const DJANGO_CURRICULUM_SUBJECTS_PATH = "/api/academics/curriculum-subjects/";

export async function GET() {
  return handleAcademicsGet(
    DJANGO_CURRICULUM_SUBJECTS_PATH,
    parseCurriculumSubjectList,
  );
}
