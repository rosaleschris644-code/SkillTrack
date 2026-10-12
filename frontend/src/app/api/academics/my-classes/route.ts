import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseTeacherMyClassesPage } from "@/lib/academics/types";

export async function GET(request: Request) {
  // Preserve every parameter, including duplicates and empty/unknown values:
  // Django owns pagination validation. The Admin list allow-list drops these.
  return handleAcademicsGet(
    `/api/academics/my-classes/${new URL(request.url).search}`,
    parseTeacherMyClassesPage,
  );
}
