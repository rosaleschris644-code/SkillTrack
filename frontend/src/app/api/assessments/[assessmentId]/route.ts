import {
  handleAssessmentDelete,
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import { parseAssessmentDetail } from "@/lib/assessments/types";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

interface AssessmentRouteContext {
  params: Promise<{ assessmentId: string }>;
}

async function assessmentPath(
  context: AssessmentRouteContext,
): Promise<string | null> {
  const { assessmentId } = await context.params;
  const parsedId = parsePositiveResourceId(assessmentId);
  return parsedId ? `/api/assessments/${parsedId}/` : null;
}

export async function GET(
  _request: Request,
  context: AssessmentRouteContext,
) {
  const path = await assessmentPath(context);
  return path
    ? handleAssessmentGet(path, parseAssessmentDetail)
    : apiError("Not found.", 404);
}

export async function PUT(request: Request, context: AssessmentRouteContext) {
  const path = await assessmentPath(context);
  return path
    ? handleAssessmentMutation(
        request,
        path,
        "PUT",
        parseAssessmentDetail,
      )
    : apiError("Not found.", 404);
}

export async function PATCH(
  request: Request,
  context: AssessmentRouteContext,
) {
  const path = await assessmentPath(context);
  return path
    ? handleAssessmentMutation(
        request,
        path,
        "PATCH",
        parseAssessmentDetail,
      )
    : apiError("Not found.", 404);
}

export async function DELETE(
  request: Request,
  context: AssessmentRouteContext,
) {
  const path = await assessmentPath(context);
  return path
    ? handleAssessmentDelete(request, path)
    : apiError("Not found.", 404);
}
