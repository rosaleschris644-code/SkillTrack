import { handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseTeachingClassRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface TeachingClassRouteContext {
  params: Promise<{ teachingClassId: string }>;
}

export async function PATCH(
  request: Request,
  context: TeachingClassRouteContext,
) {
  const { teachingClassId } = await context.params;
  const id = parsePositiveResourceId(teachingClassId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    `/api/academics/teaching-classes/${id}/`,
    "PATCH",
    parseTeachingClassRecord,
  );
}
