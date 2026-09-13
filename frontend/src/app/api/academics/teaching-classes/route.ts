import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseTeachingClassList,
  parseTeachingClassRecord,
} from "@/lib/academics/types";

const DJANGO_TEACHING_CLASSES_PATH = "/api/academics/teaching-classes/";

export async function GET() {
  return handleAcademicsGet(
    DJANGO_TEACHING_CLASSES_PATH,
    parseTeachingClassList,
  );
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_TEACHING_CLASSES_PATH,
    "POST",
    parseTeachingClassRecord,
  );
}
