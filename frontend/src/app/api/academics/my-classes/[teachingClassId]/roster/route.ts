import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseTeacherClassRosterPage } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface TeacherClassRosterRouteContext {
  params: Promise<{ teachingClassId: string }>;
}

export async function GET(request: Request, context: TeacherClassRosterRouteContext) {
  const { teachingClassId } = await context.params;
  const id = parsePositiveResourceId(teachingClassId);
  if (!id) return apiError("Not found.", 404);
  return handleAcademicsGet(
    `/api/academics/my-classes/${id}/roster/${new URL(request.url).search}`,
    (value) => {
      const data = parseTeacherClassRosterPage(value);
      return data?.teaching_class.id === id ? data : null;
    },
  );
}
