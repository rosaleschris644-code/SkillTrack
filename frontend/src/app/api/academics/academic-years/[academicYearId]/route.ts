import { handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseAcademicYearRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface AcademicYearRouteContext {
  params: Promise<{ academicYearId: string }>;
}

export async function PATCH(
  request: Request,
  context: AcademicYearRouteContext,
) {
  const { academicYearId } = await context.params;
  const id = parsePositiveResourceId(academicYearId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    `/api/academics/academic-years/${id}/`,
    "PATCH",
    parseAcademicYearRecord,
  );
}
