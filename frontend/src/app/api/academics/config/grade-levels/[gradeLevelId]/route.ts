import { handleAcademicsDelete, handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseGradeLevelRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface GradeLevelRouteContext {
  params: Promise<{ gradeLevelId: string }>;
}

export async function PATCH(
  request: Request,
  context: GradeLevelRouteContext,
) {
  const { gradeLevelId } = await context.params;
  const id = parsePositiveResourceId(gradeLevelId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    `/api/academics/config/grade-levels/${id}/`,
    "PATCH",
    parseGradeLevelRecord,
  );
}

export async function DELETE(
  request: Request,
  context: GradeLevelRouteContext,
) {
  const { gradeLevelId } = await context.params;
  const id = parsePositiveResourceId(gradeLevelId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsDelete(
    request,
    `/api/academics/config/grade-levels/${id}/`,
  );
}
