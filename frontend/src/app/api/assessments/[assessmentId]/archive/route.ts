import { handleAssessmentAction } from "@/lib/assessments/handlers";
import {
  parseAssessmentArchiveApiError,
  parseAssessmentArchiveResult,
} from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";

const ARCHIVE_CONFLICT_STATUSES = new Set([409]);

interface RouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function POST(request: Request, { params }: RouteContext) {
  const { assessmentId } = await params;
  const parsedId = parsePositiveResourceId(assessmentId);
  if (parsedId === null) {
    return new Response(null, { status: 404 });
  }

  return handleAssessmentAction(
    request,
    `/api/assessments/${parsedId}/archive/`,
    parseAssessmentArchiveResult,
    ARCHIVE_CONFLICT_STATUSES,
    parseAssessmentArchiveApiError,
  );
}
