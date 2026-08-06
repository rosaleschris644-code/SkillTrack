import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseCurriculumDeletionPreview } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface FrameworkDeletionPreviewRouteContext {
  params: Promise<{ frameworkId: string }>;
}

export async function GET(
  _request: Request,
  context: FrameworkDeletionPreviewRouteContext,
) {
  const { frameworkId } = await context.params;
  const id = parsePositiveResourceId(frameworkId);
  if (!id) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsGet(
    `/api/academics/config/frameworks/${id}/deletion-preview/`,
    parseCurriculumDeletionPreview,
  );
}
