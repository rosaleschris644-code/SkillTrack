import { handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseAcademicYearRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface AcademicYearActivateRouteContext {
  params: Promise<{ academicYearId: string }>;
}

export async function POST(
  request: Request,
  context: AcademicYearActivateRouteContext,
) {
  const { academicYearId } = await context.params;
  const id = parsePositiveResourceId(academicYearId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    `/api/academics/academic-years/${id}/activate/`,
    "POST",
    parseAcademicYearRecord,
  );
}
