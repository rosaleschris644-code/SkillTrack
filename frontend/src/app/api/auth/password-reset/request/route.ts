import { backendFailureResponse, requestDjango, unexpectedBackendResponse } from "@/lib/auth/backend";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError, authEmptyResponse } from "@/lib/auth/responses";
import { readJsonObject } from "@/lib/assessments/validation";

export async function POST(request: Request) {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const parsed = await readJsonObject(request);
  if (parsed.error) return parsed.error;
  const { username, email } = parsed.body;
  if (
    Object.keys(parsed.body).length !== 2 ||
    typeof username !== "string" || username.trim().length === 0 || username.length > 150 ||
    typeof email !== "string" || email.length > 254 || !email.includes("@")
  ) return apiError("Enter your username and email address.", 400);

  const response = await requestDjango("/api/auth/password-reset/request/", {
    method: "POST", body: { username, email },
  });
  if (response.ok && response.status === 204) return authEmptyResponse();
  if (response.status === 429) return apiError("Too many requests. Please try again later.", 429);
  if (!response.ok) return backendFailureResponse(response, "Unable to request a password reset.");
  return unexpectedBackendResponse("POST /api/auth/password-reset/request/");
}
