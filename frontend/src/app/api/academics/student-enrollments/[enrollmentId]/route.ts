import { handleAcademicsMutation } from "@/lib/academics/handlers";
import { parseStudentEnrollmentRecord } from "@/lib/academics/types";
import { parsePositiveResourceId } from "@/lib/academics/validation";
import { apiError } from "@/lib/auth/responses";

interface StudentEnrollmentRouteContext {
  params: Promise<{ enrollmentId: string }>;
}

async function enrollmentPath(
  context: StudentEnrollmentRouteContext,
): Promise<string | null> {
  const { enrollmentId } = await context.params;
  const id = parsePositiveResourceId(enrollmentId);
  return id ? `/api/academics/student-enrollments/${id}/` : null;
}

export async function PATCH(
  request: Request,
  context: StudentEnrollmentRouteContext,
) {
  const path = await enrollmentPath(context);
  if (!path) {
    return apiError("Not found.", 404);
  }

  return handleAcademicsMutation(
    request,
    path,
    "PATCH",
    parseStudentEnrollmentRecord,
  );
}
