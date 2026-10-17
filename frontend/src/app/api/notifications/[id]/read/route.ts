import { handleAssessmentEmptyBodyAction } from "@/lib/assessments/handlers";
import { parsePositiveResourceId } from "@/lib/resource-id";
import { apiError } from "@/lib/auth/responses";
import { parseNotificationRead } from "@/lib/notifications/types";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = parsePositiveResourceId((await context.params).id);
  if (!id) return apiError("Not found.", 404);
  if (new URL(request.url).search) return apiError("This action does not accept query parameters.", 400);
  return handleAssessmentEmptyBodyAction(request, `/api/notifications/${id}/read/`, (value) => {
    const item = parseNotificationRead(value);
    return item?.id === id ? item : null;
  });
}
