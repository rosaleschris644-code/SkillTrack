import { parseIntegrityTeacherSummary } from "@/lib/assessments/integrity";
import { forwardIntegrity, integrityQueryError } from "@/lib/assessments/integrity-handlers";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

export async function GET(request: Request, context: { params: Promise<{ assessmentId: string; submissionId: string }> }) {
  const params = await context.params;
  const assessment = parsePositiveResourceId(params.assessmentId);
  const submission = parsePositiveResourceId(params.submissionId);
  if (assessment === null || submission === null) return apiError("Not found.", 404);
  return integrityQueryError(request) ?? forwardIntegrity(
    `/api/assessments/${assessment}/submissions/${submission}/integrity/`, "GET", parseIntegrityTeacherSummary);
}
