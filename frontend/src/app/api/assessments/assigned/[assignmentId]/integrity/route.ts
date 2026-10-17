import { parseIntegritySignalInput, parseIntegritySignalReceipt, parseIntegrityStudentPolicy } from "@/lib/assessments/integrity";
import { forwardIntegrity, integrityMutation, integrityQueryError } from "@/lib/assessments/integrity-handlers";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

type Context = { params: Promise<{ assignmentId: string }> };

export async function GET(request: Request, context: Context) {
  const id = parsePositiveResourceId((await context.params).assignmentId);
  if (id === null) return apiError("Not found.", 404);
  return integrityQueryError(request) ?? forwardIntegrity(`/api/assessments/assigned/${id}/integrity/`, "GET", parseIntegrityStudentPolicy);
}

export async function POST(request: Request, context: Context) {
  const id = parsePositiveResourceId((await context.params).assignmentId);
  if (id === null) return apiError("Not found.", 404);
  const response = await integrityMutation(request, `/api/assessments/assigned/${id}/integrity/`, "POST",
    parseIntegritySignalInput, (value, input) => parseIntegritySignalReceipt(value, input.event_id));
  if (response.ok) {
    const receipt = parseIntegritySignalReceipt(await response.clone().json());
    if (!receipt || receipt.created !== (response.status === 201)) {
      // Keep any HttpOnly cookies rotated by the shared session boundary.
      return new Response(JSON.stringify({ detail: "SkillTrack returned an invalid response." }),
        { status: 502, headers: response.headers });
    }
  }
  return response;
}
