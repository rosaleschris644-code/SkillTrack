import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseSubmissionResult } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface ResultRouteContext {
  params: Promise<{ assignmentId: string }>;
}

// A 404 here can mean two different things: "not your assignment" (generic,
// no code) or "yours, but not submitted yet" (`submission.not_found`). The
// sanitized body passes through so the client can tell them apart instead of
// both collapsing to the same generic message.
const PASSTHROUGH_STATUSES = new Set([404]);

export async function GET(
  _request: Request,
  context: ResultRouteContext,
) {
  const { assignmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assignmentId);
  if (!parsedId) {
    return apiError("Not found.", 404);
  }

  return handleAssessmentGet(
    `/api/assessments/assigned/${parsedId}/result/`,
    parseSubmissionResult,
    PASSTHROUGH_STATUSES,
  );
}
