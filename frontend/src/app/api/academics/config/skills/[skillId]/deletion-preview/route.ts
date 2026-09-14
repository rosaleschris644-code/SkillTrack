import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseCurriculumDeletionPreview } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface SkillDeletionPreviewRouteContext {
  params: Promise<{ skillId: string }>;
}

export async function GET(
  _request: Request,
  context: SkillDeletionPreviewRouteContext,
) {
  const { skillId } = await context.params;
  const id = parsePositiveResourceId(skillId);
  if (!id) return apiError("Not found.", 404);
  return handleAcademicsGet(
    `/api/academics/config/skills/${id}/deletion-preview/`,
    parseCurriculumDeletionPreview,
  );
}
