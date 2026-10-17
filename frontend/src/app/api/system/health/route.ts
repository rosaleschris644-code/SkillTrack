import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { parseSystemHealth } from "@/lib/system-health/types";

export async function GET() {
  return handleAssessmentGet("/api/system/health/", parseSystemHealth);
}
