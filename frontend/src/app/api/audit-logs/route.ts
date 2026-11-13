import { handleAssessmentGet } from "@/lib/assessments/handlers";
import { apiError } from "@/lib/auth/responses";
import { parseAuditPage, validAuditQuery } from "@/lib/audit-logs/types";

export async function GET(request: Request) {
  const { searchParams, search } = new URL(request.url);
  if (!validAuditQuery(searchParams)) return apiError("Audit log query is invalid.", 400);
  return handleAssessmentGet(`/api/audit-logs/${search}`, (value) => parseAuditPage(value, searchParams),
    new Set([400]), () => ({ detail: "Audit log query is invalid." }));
}
