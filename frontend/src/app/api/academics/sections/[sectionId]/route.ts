import { handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseSectionRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface SectionRouteContext {
  params: Promise<{ sectionId: string }>;
}

export async function PATCH(request: Request, context: SectionRouteContext) {
  const { sectionId } = await context.params;
  const id = parsePositiveResourceId(sectionId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    `/api/academics/sections/${id}/`,
    "PATCH",
    parseSectionRecord,
  );
}
