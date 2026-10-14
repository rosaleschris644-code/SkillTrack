import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { parseClassAnalyticsApiError, parseTeacherClassSkillPerformance } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

export async function GET(request: Request, context: { params: Promise<{ contextId: string }> }) {
  const id = parsePositiveResourceId((await context.params).contextId);
  if (id === null) return apiError("Not found.", 404);
  return requestAssessmentBackend({
    path: `/api/assessments/class-analytics/contexts/${id}/performance/${new URL(request.url).search}`,
    method: "GET",
    expectedSuccessStatuses: new Set([200]),
    parseSuccess: (value) => parseTeacherClassSkillPerformance(value, id),
    passthroughErrorStatuses: new Set([400, 409, 413]),
    parsePassthroughError: parseClassAnalyticsApiError,
  });
}
