import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseCurriculumDeletionPreview } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface SubjectDeletionPreviewRouteContext {
  params: Promise<{ subjectId: string }>;
}

export async function GET(
  _request: Request,
  context: SubjectDeletionPreviewRouteContext,
) {
  const { subjectId } = await context.params;
  const id = parsePositiveResourceId(subjectId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsGet(
    `/api/academics/config/subjects/${id}/deletion-preview/`,
    parseCurriculumDeletionPreview,
  );
}
