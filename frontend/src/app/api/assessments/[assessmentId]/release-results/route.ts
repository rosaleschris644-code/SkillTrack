import { handleAssessmentEmptyBodyAction } from "@/lib/assessments/handlers";
import {
  parseAssessmentResultReleaseApiError,
  parseAssessmentResultReleaseResult,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface RouteContext {
  params: Promise<{ assessmentId: string }>;
}

const RELEASE_CONFLICT_STATUSES = new Set([409]);

export async function POST(request: Request, { params }: RouteContext) {
  const { assessmentId } = await params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (!parsedId) return apiError("Not found.", 404);

  return handleAssessmentEmptyBodyAction(
    request,
    `/api/assessments/${parsedId}/release-results/`,
    parseAssessmentResultReleaseResult,
    RELEASE_CONFLICT_STATUSES,
    parseAssessmentResultReleaseApiError,
  );
}
