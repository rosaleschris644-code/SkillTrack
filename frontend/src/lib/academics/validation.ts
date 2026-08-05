import "server-only";

import { apiError } from "@/lib/auth/responses";

const MAX_REQUEST_BODY_BYTES = 64 * 1024;

export interface ParsedJsonObject {
  body: Record<string, unknown>;
  error: null;
}

export interface InvalidJsonObject {
  body: null;
  error: Response;
}

export function parsePositiveResourceId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export async function readJsonObject(
  request: Request,
): Promise<ParsedJsonObject | InvalidJsonObject> {
  const contentType = request.headers.get("content-type")?.toLowerCase();
  if (
    !contentType?.includes("application/json") &&
    !contentType?.includes("+json")
  ) {
    return {
      body: null,
      error: apiError("A JSON request body is required.", 400),
    };
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength) {
    const parsedLength = Number(declaredLength);
    if (
      Number.isFinite(parsedLength) &&
      parsedLength > MAX_REQUEST_BODY_BYTES
    ) {
      return {
        body: null,
        error: apiError("The request body is too large.", 413),
      };
    }
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return {
      body: null,
      error: apiError("A valid JSON request body is required.", 400),
    };
  }

  if (new TextEncoder().encode(text).byteLength > MAX_REQUEST_BODY_BYTES) {
    return {
      body: null,
      error: apiError("The request body is too large.", 413),
    };
  }

  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return {
      body: null,
      error: apiError("A valid JSON request body is required.", 400),
    };
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      body: null,
      error: apiError("The JSON request body must be an object.", 400),
    };
  }

  return { body: value as Record<string, unknown>, error: null };
}
