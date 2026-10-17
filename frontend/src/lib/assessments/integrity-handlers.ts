import "server-only";

import { requestAssessmentBackend } from "./backend";
import { INTEGRITY_ERRORS, parseIntegrityApiError, type IntegrityErrorCode } from "./integrity";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { authJsonResponse } from "@/lib/auth/responses";

export function integrityError(code: IntegrityErrorCode): Response {
  const [status, detail] = INTEGRITY_ERRORS[code];
  return authJsonResponse({ code, detail }, { status });
}

export function integrityQueryError(request: Request): Response | null {
  return new URL(request.url).searchParams.size ? integrityError("integrity.invalid_request") : null;
}

export function forwardIntegrity<T>(path: string, method: "GET" | "PATCH" | "POST",
  parser: (value: unknown) => T | null, body?: Record<string, unknown>) {
  return requestAssessmentBackend({ path, method, body, parseSuccess: parser,
    expectedSuccessStatuses: new Set(method === "POST" ? [200, 201] : [200]),
    passthroughErrorStatuses: new Set([400, 403, 409, 413, 429]),
    typedPassthroughErrorStatuses: new Set([503]),
    parsePassthroughError: (value, status) => status === 429
      ? { detail: "Too many requests. Please try again shortly." } : parseIntegrityApiError(value, status),
  });
}

export async function integrityMutation<T, I extends Record<string, unknown>>(request: Request, path: string,
  method: "PATCH" | "POST", parseInput: (value: unknown) => I | null,
  parseSuccess: (value: unknown, input: I) => T | null): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const queryError = integrityQueryError(request);
  if (queryError) return queryError;
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    return integrityError("integrity.invalid_request");
  }
  // Match Django's 1 KiB bound while reading, including chunked requests.
  const reader = request.body?.getReader();
  if (!reader) return integrityError("integrity.invalid_request");
  const chunks: Uint8Array[] = [];
  let size = 0;
  let value: unknown;
  try {
    for (;;) {
      const { value: chunk, done } = await reader.read();
      if (done) break;
      size += chunk.byteLength;
      if (size > 1024) {
        await reader.cancel().catch(() => undefined);
        return integrityError("integrity.payload_too_large");
      }
      chunks.push(chunk);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return integrityError("integrity.invalid_request");
  } finally {
    reader.releaseLock();
  }
  const input = parseInput(value);
  if (!input) return integrityError("integrity.invalid_request");
  return forwardIntegrity(path, method, (response) => parseSuccess(response, input), input);
}
