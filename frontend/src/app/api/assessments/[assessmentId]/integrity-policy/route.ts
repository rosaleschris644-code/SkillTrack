import { parseIntegrityTeacherPolicy } from "@/lib/assessments/integrity";
import { forwardIntegrity, integrityMutation, integrityQueryError } from "@/lib/assessments/integrity-handlers";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

type Context = { params: Promise<{ assessmentId: string }> };

export async function GET(request: Request, context: Context) {
  const id = parsePositiveResourceId((await context.params).assessmentId);
  if (id === null) return apiError("Not found.", 404);
  return integrityQueryError(request) ?? forwardIntegrity(`/api/assessments/${id}/integrity-policy/`, "GET", parseIntegrityTeacherPolicy);
}

export async function PATCH(request: Request, context: Context) {
  const id = parsePositiveResourceId((await context.params).assessmentId);
  if (id === null) return apiError("Not found.", 404);
  return integrityMutation(request, `/api/assessments/${id}/integrity-policy/`, "PATCH",
    parseIntegrityTeacherPolicy, parseIntegrityTeacherPolicy);
}
