import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseCurriculumDeletionPreview } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface GradeLevelDeletionPreviewRouteContext {
  params: Promise<{ gradeLevelId: string }>;
}

export async function GET(
  _request: Request,
  context: GradeLevelDeletionPreviewRouteContext,
) {
  const { gradeLevelId } = await context.params;
  const id = parsePositiveResourceId(gradeLevelId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsGet(
    `/api/academics/config/grade-levels/${id}/deletion-preview/`,
    parseCurriculumDeletionPreview,
  );
}
