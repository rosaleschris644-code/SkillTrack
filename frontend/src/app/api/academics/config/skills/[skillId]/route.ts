import {
  handleAcademicsDelete,
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import { parseSkillConfigRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface SkillRouteContext {
  params: Promise<{ skillId: string }>;
}

async function skillPath(context: SkillRouteContext): Promise<string | null> {
  const { skillId } = await context.params;
  const id = parsePositiveResourceId(skillId);
  return id ? `/api/academics/config/skills/${id}/` : null;
}

export async function GET(_request: Request, context: SkillRouteContext) {
  const path = await skillPath(context);
  return path
    ? handleAcademicsGet(path, parseSkillConfigRecord)
    : apiError("Not found.", 404);
}

export async function PATCH(request: Request, context: SkillRouteContext) {
  const path = await skillPath(context);
  if (!path) return apiError("Not found.", 404);
  return handleAcademicsMutation(
    request,
    path,
    "PATCH",
    parseSkillConfigRecord,
  );
}

export async function DELETE(request: Request, context: SkillRouteContext) {
  const path = await skillPath(context);
  return path
    ? handleAcademicsDelete(request, path)
    : apiError("Not found.", 404);
}
