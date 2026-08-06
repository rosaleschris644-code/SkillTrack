import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseCurriculumDeletionPreview } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface CurriculumSubjectDeletionPreviewRouteContext {
  params: Promise<{ curriculumSubjectId: string }>;
}

export async function GET(
  _request: Request,
  context: CurriculumSubjectDeletionPreviewRouteContext,
) {
  const { curriculumSubjectId } = await context.params;
  const id = parsePositiveResourceId(curriculumSubjectId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsGet(
    `/api/academics/config/curriculum-subjects/${id}/deletion-preview/`,
    parseCurriculumDeletionPreview,
  );
}
