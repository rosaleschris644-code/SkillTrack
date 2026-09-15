import {
  backendFailureResponse,
  requestDjango,
  unexpectedBackendResponse,
} from "@/lib/auth/backend";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { authEmptyResponse, authJsonResponse } from "@/lib/auth/responses";
import { readJsonObject } from "@/lib/assessments/validation";

const DJANGO_SETUP_COMPLETE_PATH = "/api/auth/setup/complete/";
const GENERIC_TOKEN_ERROR = "This setup link is invalid or expired.";
const MAX_ERROR_MESSAGES = 20;
const MAX_ERROR_MESSAGE_LENGTH = 300;
const ALLOWED_ERROR_KEYS = new Set([
  "token",
  "password",
  "non_field_errors",
]);

function includesSubmittedCredential(
  message: string,
  submittedToken: unknown,
  submittedPassword: unknown,
): boolean {
  return [submittedToken, submittedPassword].some(
    (credential) =>
      typeof credential === "string" &&
      credential.length > 0 &&
      message.includes(credential),
  );
}

function parseSafeErrorMessages(
  value: unknown,
  submittedToken: unknown,
  submittedPassword: unknown,
): string[] | null {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_ERROR_MESSAGES
  ) {
    return null;
  }

  const messages: string[] = [];
  for (const item of value) {
    if (
      typeof item !== "string" ||
      item.length === 0 ||
      item.length > MAX_ERROR_MESSAGE_LENGTH ||
      includesSubmittedCredential(item, submittedToken, submittedPassword)
    ) {
      return null;
    }
    messages.push(item);
  }
  return messages;
}

function sanitizeSetupCompletionErrors(
  value: unknown,
  submittedToken: unknown,
  submittedPassword: unknown,
): Record<string, string[]> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const entries = Object.entries(value);
  if (
    entries.length === 0 ||
    entries.some(([key]) => !ALLOWED_ERROR_KEYS.has(key))
  ) {
    return null;
  }

  const sanitized: Record<string, string[]> = {};
  for (const [key, rawMessages] of entries) {
    const messages = parseSafeErrorMessages(
      rawMessages,
      submittedToken,
      submittedPassword,
    );
    if (!messages) {
      return null;
    }
    sanitized[key] = key === "token" ? [GENERIC_TOKEN_ERROR] : messages;
  }
  return sanitized;
}

export async function POST(request: Request) {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) {
    return parsedBody.error;
  }

  const body = {
    token: parsedBody.body.token,
    password: parsedBody.body.password,
  };
  const backendResponse = await requestDjango(DJANGO_SETUP_COMPLETE_PATH, {
    method: "POST",
    body,
  });

  if (!backendResponse.ok) {
    if (backendResponse.status === 400 && !backendResponse.failure) {
      const error = sanitizeSetupCompletionErrors(
        backendResponse.data,
        body.token,
        body.password,
      );
      return error
        ? authJsonResponse(error, { status: 400 })
        : unexpectedBackendResponse("POST /api/auth/setup/complete/");
    }
    return backendFailureResponse(
      backendResponse,
      "Unable to complete account setup.",
    );
  }

  return backendResponse.status === 204
    ? authEmptyResponse()
    : unexpectedBackendResponse("POST /api/auth/setup/complete/");
}
