import { backendFailureResponse, requestDjango, unexpectedBackendResponse } from "@/lib/auth/backend";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { authEmptyResponse, authJsonResponse } from "@/lib/auth/responses";
import { readJsonObject } from "@/lib/assessments/validation";

const TOKEN_ERROR = "This reset link is invalid or expired.";

function safeErrors(value: unknown, token: string, password: string): Record<string, string[]> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length === 0 || entries.some(([key]) => !["token", "password", "non_field_errors"].includes(key))) return null;
  const errors: Record<string, string[]> = {};
  for (const [key, raw] of entries) {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20 || raw.some(
      (item) => typeof item !== "string" || item.length === 0 || item.length > 300 ||
        (token && item.includes(token)) || (password && item.includes(password)),
    )) return null;
    errors[key] = key === "token" ? [TOKEN_ERROR] : raw as string[];
  }
  return errors;
}

export async function POST(request: Request) {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const parsed = await readJsonObject(request);
  if (parsed.error) return parsed.error;
  const { token, password } = parsed.body;
  if (Object.keys(parsed.body).length !== 2 || typeof token !== "string" || !token ||
      typeof password !== "string" || !password) {
    return authJsonResponse({ token: [TOKEN_ERROR] }, { status: 400 });
  }
  const response = await requestDjango("/api/auth/password-reset/complete/", {
    method: "POST", body: { token, password },
  });
  if (response.ok && response.status === 204) return authEmptyResponse();
  if (response.status === 400 && !response.failure) {
    const errors = safeErrors(response.data, token, password);
    return errors ? authJsonResponse(errors, { status: 400 }) : unexpectedBackendResponse("POST /api/auth/password-reset/complete/");
  }
  if (!response.ok) return backendFailureResponse(response, "Unable to reset password.");
  return unexpectedBackendResponse("POST /api/auth/password-reset/complete/");
}
