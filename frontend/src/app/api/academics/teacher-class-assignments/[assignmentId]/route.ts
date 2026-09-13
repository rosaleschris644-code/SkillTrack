import {
  handleAcademicsDelete,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import { parseTeacherClassAssignmentRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface TeacherClassAssignmentRouteContext {
  params: Promise<{ assignmentId: string }>;
}

async function assignmentPath(
  context: TeacherClassAssignmentRouteContext,
): Promise<string | null> {
  const { assignmentId } = await context.params;
  const id = parsePositiveResourceId(assignmentId);
  return id
    ? `/api/academics/teacher-class-assignments/${id}/`
    : null;
}

export async function PATCH(
  request: Request,
  context: TeacherClassAssignmentRouteContext,
) {
  const path = await assignmentPath(context);
  if (!path) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    path,
    "PATCH",
    parseTeacherClassAssignmentRecord,
  );
}

export async function DELETE(
  request: Request,
  context: TeacherClassAssignmentRouteContext,
) {
  const path = await assignmentPath(context);
  if (!path) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsDelete(request, path);
}
