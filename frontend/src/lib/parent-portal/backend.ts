import "server-only";

import { requestDjango, type DjangoResponse } from "@/lib/auth/backend";
import { getDjangoApiBaseUrl } from "@/lib/auth/config";
import {
  clearAuthCookies,
  readAuthCookies,
  replaceRefreshedCookies,
} from "@/lib/auth/cookies";
import {
  apiError,
  authEmptyResponse,
  authJsonResponse,
} from "@/lib/auth/responses";
import { parseBackendRefreshResponse } from "@/lib/auth/types";
import type { SuccessParser } from "@/lib/parent-portal/types";

export type ParentPortalMethod = "GET" | "POST" | "PATCH" | "DELETE";

interface ParentPortalBackendRequest<T> {
  path: string;
  method: ParentPortalMethod;
  body?: Record<string, unknown>;
  parseSuccess?: SuccessParser<T>;
  expectsEmpty?: boolean;
  // Statuses whose sanitized JSON body should reach the caller as-is — e.g.
  // a 409 for an already-reviewed request. Every other status keeps the
  // generic messages below unchanged.
  passthroughErrorStatuses?: ReadonlySet<number>;
  parsePassthroughError?: (value: unknown, status: number) => unknown | null;
}

type RefreshResult =
  | { kind: "success"; access: string; refresh?: string }
  | { kind: "authentication" }
  | { kind: "unavailable" }
  | { kind: "invalid" };

const FORBIDDEN_ERROR_KEYS = /(password|token|cookie|authorization|secret)/i;
const SAFE_ERROR_KEY = /^[A-Za-z0-9_.-]{1,80}$/;
const MAX_PARENT_REPORT_PDF_BYTES = 5 * 1024 * 1024;

type PdfBackendResponse =
  | { kind: "success"; bytes: Uint8Array<ArrayBuffer> }
  | { kind: "response"; status: number }
  | { kind: "configuration" | "network" | "invalid" };

function sanitizeErrorJson(value: unknown, depth = 0): unknown | undefined {
  if (depth > 5) {
    return undefined;
  }
  if (
    value === null ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value)) ||
    (typeof value === "string" && value.length <= 1000)
  ) {
    return value;
  }
  if (Array.isArray(value) && value.length <= 100) {
    const sanitized = value.map((item) => sanitizeErrorJson(item, depth + 1));
    return sanitized.some((item) => item === undefined)
      ? undefined
      : sanitized;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value);
    if (entries.length > 100) {
      return undefined;
    }
    const result: Record<string, unknown> = {};
    for (const [key, item] of entries) {
      if (!SAFE_ERROR_KEY.test(key) || FORBIDDEN_ERROR_KEYS.test(key)) {
        return undefined;
      }
      const sanitized = sanitizeErrorJson(item, depth + 1);
      if (sanitized === undefined) {
        return undefined;
      }
      result[key] = sanitized;
    }
    return result;
  }

  return undefined;
}

async function refreshParentPortalSession(
  refreshToken: string,
): Promise<RefreshResult> {
  const response = await requestDjango("/api/auth/refresh/", {
    method: "POST",
    body: { refresh: refreshToken },
  });

  if (response.failure || response.status >= 500) {
    return { kind: "unavailable" };
  }
  if (!response.ok) {
    if ([400, 401, 403].includes(response.status)) {
      return { kind: "authentication" };
    }
    return { kind: "invalid" };
  }

  const refreshed = parseBackendRefreshResponse(response.data);
  if (!refreshed) {
    return { kind: "invalid" };
  }

  return {
    kind: "success",
    access: refreshed.access,
    refresh: refreshed.refresh,
  };
}

function refreshFailureResponse(result: RefreshResult): Response {
  if (result.kind === "unavailable") {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  if (result.kind === "invalid") {
    return clearAuthCookies(
      apiError("SkillTrack returned an invalid response.", 502),
    );
  }
  return clearAuthCookies(apiError("Authentication required.", 401));
}

async function readBoundedPdfBody(
  response: Response,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return null;
    }
    const declaredLength = Number(contentLength);
    if (
      !Number.isSafeInteger(declaredLength) ||
      declaredLength <= 0 ||
      declaredLength > MAX_PARENT_REPORT_PDF_BYTES
    ) {
      return null;
    }
  }

  if (!response.body) {
    return null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalLength += value.byteLength;
    if (totalLength > MAX_PARENT_REPORT_PDF_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  if (totalLength === 0) {
    return null;
  }

  const bytes = new Uint8Array(new ArrayBuffer(totalLength));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function fetchParentReportPdf(
  path: string,
  accessToken: string,
): Promise<PdfBackendResponse> {
  let url: URL;
  try {
    url = new URL(path, `${getDjangoApiBaseUrl()}/`);
  } catch {
    return { kind: "configuration" };
  }

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        // The current DRF view returns a PDF HttpResponse outside its renderer set.
        Accept: "*/*",
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
      redirect: "manual",
    });

    if (!response.ok) {
      return { kind: "response", status: response.status };
    }
    if (response.status !== 200) {
      return { kind: "invalid" };
    }

    const contentType = response.headers
      .get("content-type")
      ?.split(";", 1)[0]
      .trim()
      .toLowerCase();
    if (contentType !== "application/pdf") {
      return { kind: "invalid" };
    }

    const bytes = await readBoundedPdfBody(response);
    if (
      !bytes ||
      bytes.byteLength < 5 ||
      bytes[0] !== 0x25 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x44 ||
      bytes[3] !== 0x46 ||
      bytes[4] !== 0x2d
    ) {
      return { kind: "invalid" };
    }
    return { kind: "success", bytes };
  } catch {
    return { kind: "network" };
  }
}

function pdfFailureResponse(result: PdfBackendResponse): Response {
  if (result.kind === "response") {
    if (result.status === 403) return apiError("Forbidden.", 403);
    if (result.status === 404) return apiError("Not found.", 404);
    if (result.status >= 500) {
      return apiError(
        "SkillTrack is temporarily unavailable. Please try again.",
        503,
      );
    }
  }
  if (result.kind === "configuration" || result.kind === "network") {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  return apiError("SkillTrack returned an invalid response.", 502);
}

function successfulPdfResponse(bytes: Uint8Array<ArrayBuffer>): Response {
  return new Response(bytes.buffer, {
    status: 200,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": 'attachment; filename="skilltrack-report.pdf"',
      "Content-Type": "application/pdf",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function requestParentReportPdfBackend(
  path: string,
): Promise<Response> {
  const { access, refresh } = await readAuthCookies();
  let accessToken = access;
  let refreshAttempted = false;
  let refreshedTokens: Extract<RefreshResult, { kind: "success" }> | null =
    null;
  const finalize = (response: Response) =>
    refreshedTokens
      ? replaceRefreshedCookies(
          response,
          refreshedTokens.access,
          refreshedTokens.refresh,
        )
      : response;

  if (!accessToken) {
    if (!refresh) {
      return apiError("Authentication required.", 401);
    }
    refreshAttempted = true;
    const refreshResult = await refreshParentPortalSession(refresh);
    if (refreshResult.kind !== "success") {
      return refreshFailureResponse(refreshResult);
    }
    refreshedTokens = refreshResult;
    accessToken = refreshResult.access;
  }

  let backendResponse = await fetchParentReportPdf(path, accessToken);
  if (
    backendResponse.kind === "response" &&
    backendResponse.status === 401 &&
    !refreshAttempted &&
    refresh
  ) {
    refreshAttempted = true;
    const refreshResult = await refreshParentPortalSession(refresh);
    if (refreshResult.kind !== "success") {
      return refreshFailureResponse(refreshResult);
    }
    refreshedTokens = refreshResult;
    backendResponse = await fetchParentReportPdf(path, refreshResult.access);
  }

  if (backendResponse.kind === "response" && backendResponse.status === 401) {
    return clearAuthCookies(apiError("Authentication required.", 401));
  }
  if (backendResponse.kind !== "success") {
    return finalize(pdfFailureResponse(backendResponse));
  }
  return finalize(successfulPdfResponse(backendResponse.bytes));
}

function safeBackendFailure<T>(
  response: DjangoResponse,
  request: ParentPortalBackendRequest<T>,
): Response {
  if (response.failure || response.status >= 500) {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  if (request.passthroughErrorStatuses?.has(response.status)) {
    const parsed = request.parsePassthroughError
      ? request.parsePassthroughError(response.data, response.status)
      : response.data;
    const error = parsed === null ? undefined : sanitizeErrorJson(parsed);
    if (error !== undefined) {
      return authJsonResponse(error, { status: response.status });
    }
    return apiError("SkillTrack returned an invalid response.", 502);
  }
  if (response.status === 403) {
    return apiError("Forbidden.", 403);
  }
  if (response.status === 404) {
    return apiError("Not found.", 404);
  }
  if (response.status === 400) {
    const error = sanitizeErrorJson(response.data);
    if (error !== undefined) {
      return authJsonResponse(error, { status: 400 });
    }
    return apiError("SkillTrack returned an invalid response.", 502);
  }

  return apiError("SkillTrack returned an invalid response.", 502);
}

function successfulResponse<T>(
  response: DjangoResponse,
  request: ParentPortalBackendRequest<T>,
): Response {
  if (request.expectsEmpty) {
    return response.status === 204
      ? authEmptyResponse()
      : apiError("SkillTrack returned an invalid response.", 502);
  }
  if (!request.parseSuccess || response.status === 204) {
    return apiError("SkillTrack returned an invalid response.", 502);
  }

  const parsed = request.parseSuccess(response.data);
  if (!parsed) {
    return apiError("SkillTrack returned an invalid response.", 502);
  }

  return authJsonResponse(parsed, { status: response.status });
}

export async function requestParentPortalBackend<T>(
  request: ParentPortalBackendRequest<T>,
): Promise<Response> {
  const { access, refresh } = await readAuthCookies();
  let accessToken = access;
  let refreshAttempted = false;
  let refreshedTokens: Extract<RefreshResult, { kind: "success" }> | null =
    null;
  const finalize = (response: Response) =>
    refreshedTokens
      ? replaceRefreshedCookies(
          response,
          refreshedTokens.access,
          refreshedTokens.refresh,
        )
      : response;

  if (!accessToken) {
    if (!refresh) {
      return apiError("Authentication required.", 401);
    }

    refreshAttempted = true;
    const refreshResult = await refreshParentPortalSession(refresh);
    if (refreshResult.kind !== "success") {
      return refreshFailureResponse(refreshResult);
    }
    refreshedTokens = refreshResult;
    accessToken = refreshResult.access;
  }

  let backendResponse = await requestDjango(request.path, {
    method: request.method,
    body: request.body,
    accessToken,
  });

  if (backendResponse.status === 401 && !refreshAttempted && refresh) {
    refreshAttempted = true;
    const refreshResult = await refreshParentPortalSession(refresh);
    if (refreshResult.kind !== "success") {
      return refreshFailureResponse(refreshResult);
    }
    refreshedTokens = refreshResult;
    backendResponse = await requestDjango(request.path, {
      method: request.method,
      body: request.body,
      accessToken: refreshResult.access,
    });
  }

  if (backendResponse.status === 401) {
    return clearAuthCookies(apiError("Authentication required.", 401));
  }
  if (!backendResponse.ok) {
    return finalize(safeBackendFailure(backendResponse, request));
  }

  return finalize(successfulResponse(backendResponse, request));
}
