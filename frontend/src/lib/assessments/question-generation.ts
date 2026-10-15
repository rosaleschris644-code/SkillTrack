import "server-only";

import { parseAiGenerationGuardError } from "@/lib/assessments/types";
import { apiError } from "@/lib/auth/responses";

// The shared Django transport intentionally does not forward arbitrary headers.
// Reconstruct Retry-After only from this strict, allowlisted generation error.
export async function withGenerationRetryAfter(pending: Promise<Response>): Promise<Response> {
  const response = await pending;
  if (response.status !== 429) return response;
  let value: unknown;
  try {
    value = await response.clone().json();
  } catch {
    return apiError("SkillTrack returned an invalid response.", 502);
  }
  const error = parseAiGenerationGuardError(value, 429);
  if (!error?.retry_after) return apiError("SkillTrack returned an invalid response.", 502);
  response.headers.set("Retry-After", String(error.retry_after));
  return response;
}
