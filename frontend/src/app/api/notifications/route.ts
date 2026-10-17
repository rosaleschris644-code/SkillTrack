import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseNotificationPage } from "@/lib/notifications/types";

export async function GET(request: Request) {
  // Preserve duplicates/unknown parameters for authoritative Django validation.
  return handleAssessmentGet(`/api/notifications/${new URL(request.url).search}`, parseNotificationPage);
}
