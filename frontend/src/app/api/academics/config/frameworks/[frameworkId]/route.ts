import { handleAcademicsDelete, handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseCurriculumFrameworkRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface FrameworkRouteContext {
  params: Promise<{ frameworkId: string }>;
}

export async function PATCH(
  request: Request,
  context: FrameworkRouteContext,
) {
  const { frameworkId } = await context.params;
  const id = parsePositiveResourceId(frameworkId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    `/api/academics/config/frameworks/${id}/`,
    "PATCH",
    parseCurriculumFrameworkRecord,
  );
}

export async function DELETE(
  request: Request,
  context: FrameworkRouteContext,
) {
  const { frameworkId } = await context.params;
  const id = parsePositiveResourceId(frameworkId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsDelete(
    request,
    `/api/academics/config/frameworks/${id}/`,
  );
}
