import { handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseCurriculumSubjectRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface CurriculumSubjectRouteContext {
  params: Promise<{ curriculumSubjectId: string }>;
}

export async function PATCH(
  request: Request,
  context: CurriculumSubjectRouteContext,
) {
  const { curriculumSubjectId } = await context.params;
  const id = parsePositiveResourceId(curriculumSubjectId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    `/api/academics/config/curriculum-subjects/${id}/`,
    "PATCH",
    parseCurriculumSubjectRecord,
  );
}
