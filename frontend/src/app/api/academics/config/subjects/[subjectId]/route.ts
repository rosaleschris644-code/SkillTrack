import { handleAcademicsDelete, handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseSubjectRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface SubjectRouteContext {
  params: Promise<{ subjectId: string }>;
}

export async function PATCH(request: Request, context: SubjectRouteContext) {
  const { subjectId } = await context.params;
  const id = parsePositiveResourceId(subjectId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    `/api/academics/config/subjects/${id}/`,
    "PATCH",
    parseSubjectRecord,
  );
}

export async function DELETE(
  request: Request,
  context: SubjectRouteContext,
) {
  const { subjectId } = await context.params;
  const id = parsePositiveResourceId(subjectId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsDelete(
    request,
    `/api/academics/config/subjects/${id}/`,
  );
}
