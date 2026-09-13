import "server-only";

import {
  requestDjango,
  type DjangoResponse,
} from "@/lib/auth/backend";
import {
  clearAuthCookies,
  readAuthCookies,
  replaceRefreshedCookies,
} from "@/lib/auth/cookies";
import { apiError, authEmptyResponse, authJsonResponse } from "@/lib/auth/responses";
import { parseBackendRefreshResponse } from "@/lib/auth/types";
import type { SuccessParser } from "@/lib/academics/types";

type RefreshResult =
  | { kind: "success"; access: string; refresh?: string }
  | { kind: "authentication" }
  | { kind: "unavailable" }
  | { kind: "invalid" };

async function refreshAcademicsSession(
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

function safeBackendFailure(response: DjangoResponse): Response {
  if (response.failure || response.status >= 500) {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  if (response.status === 400) {
    const error = sanitizeErrorJson(response.data);
    if (error !== undefined) {
      return authJsonResponse(error, { status: 400 });
    }
    return apiError("SkillTrack returned an invalid response.", 502);
  }
  if (response.status === 403) {
    return apiError("Forbidden.", 403);
  }
  if (response.status === 404) {
    return apiError("Not found.", 404);
  }

  return apiError("SkillTrack returned an invalid response.", 502);
}

export async function requestAcademicsBackend<T>(
  path: string,
  parseSuccess: SuccessParser<T>,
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
    const refreshResult = await refreshAcademicsSession(refresh);
    if (refreshResult.kind !== "success") {
      return refreshFailureResponse(refreshResult);
    }
    refreshedTokens = refreshResult;
    accessToken = refreshResult.access;
  }

  let backendResponse = await requestDjango(path, {
    method: "GET",
    accessToken,
  });

  if (backendResponse.status === 401 && !refreshAttempted && refresh) {
    refreshAttempted = true;
    const refreshResult = await refreshAcademicsSession(refresh);
    if (refreshResult.kind !== "success") {
      return refreshFailureResponse(refreshResult);
    }
    refreshedTokens = refreshResult;
    backendResponse = await requestDjango(path, {
      method: "GET",
      accessToken: refreshResult.access,
    });
  }

  if (backendResponse.status === 401) {
    return clearAuthCookies(apiError("Authentication required.", 401));
  }
  if (!backendResponse.ok) {
    return finalize(safeBackendFailure(backendResponse));
  }

  const parsed = parseSuccess(backendResponse.data);
  if (!parsed) {
    return finalize(
      apiError("SkillTrack returned an invalid response.", 502),
    );
  }

  return finalize(authJsonResponse(parsed, { status: backendResponse.status }));
}

const FORBIDDEN_ERROR_KEYS = /(password|token|cookie|authorization|secret)/i;
const SAFE_ERROR_KEY = /^[A-Za-z0-9_.-]{1,80}$/;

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

export type AcademicsMutationMethod = "POST" | "PATCH";

interface AcademicsMutationRequest<T> {
  path: string;
  method: AcademicsMutationMethod;
  body: Record<string, unknown>;
  parseSuccess: SuccessParser<T>;
}

function safeMutationFailure(response: DjangoResponse): Response {
  if (response.failure || response.status >= 500) {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  if (response.status === 400) {
    const error = sanitizeErrorJson(response.data);
    if (error !== undefined) {
      return authJsonResponse(error, { status: 400 });
    }
    return apiError("SkillTrack returned an invalid response.", 502);
  }
  if (response.status === 403) {
    return apiError("Forbidden.", 403);
  }
  if (response.status === 404) {
    return apiError("Not found.", 404);
  }

  return apiError("SkillTrack returned an invalid response.", 502);
}

/**
 * A separate entry point from requestAcademicsBackend, kept narrowly scoped
 * to POST/PATCH mutations rather than folded into the GET-only function
 * above — it forwards the sanitized backend validation body as-is on 400 so
 * field/non-field error messages reach the caller unaltered, which the GET
 * path never needs to do.
 */
export async function requestAcademicsMutationBackend<T>(
  request: AcademicsMutationRequest<T>,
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
    const refreshResult = await refreshAcademicsSession(refresh);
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
    const refreshResult = await refreshAcademicsSession(refresh);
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
    return finalize(safeMutationFailure(backendResponse));
  }

  const parsed = request.parseSuccess(backendResponse.data);
  if (!parsed) {
    return finalize(
      apiError("SkillTrack returned an invalid response.", 502),
    );
  }

  return finalize(authJsonResponse(parsed, { status: backendResponse.status }));
}

function safeDeleteFailure(response: DjangoResponse): Response {
  if (response.failure || response.status >= 500) {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  if (response.status === 400 || response.status === 409) {
    const error = sanitizeErrorJson(response.data);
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

  return apiError("SkillTrack returned an invalid response.", 502);
}

/**
 * A separate entry point from requestAcademicsMutationBackend: DELETE sends
 * no request body and a successful response is an empty 204, so neither the
 * JSON-body-required mutation path nor its JSON-success-parsing behavior
 * apply here. Structured 400 validation bodies and 409 conflict bodies
 * (active_record/has_dependencies/deletion_conflict) are forwarded sanitized
 * but otherwise unaltered, same as the mutation path does for 400 validation
 * bodies.
 */
export async function requestAcademicsDeleteBackend(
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
    const refreshResult = await refreshAcademicsSession(refresh);
    if (refreshResult.kind !== "success") {
      return refreshFailureResponse(refreshResult);
    }
    refreshedTokens = refreshResult;
    accessToken = refreshResult.access;
  }

  let backendResponse = await requestDjango(path, {
    method: "DELETE",
    accessToken,
  });

  if (backendResponse.status === 401 && !refreshAttempted && refresh) {
    refreshAttempted = true;
    const refreshResult = await refreshAcademicsSession(refresh);
    if (refreshResult.kind !== "success") {
      return refreshFailureResponse(refreshResult);
    }
    refreshedTokens = refreshResult;
    backendResponse = await requestDjango(path, {
      method: "DELETE",
      accessToken: refreshResult.access,
    });
  }

  if (backendResponse.status === 401) {
    return clearAuthCookies(apiError("Authentication required.", 401));
  }
  if (!backendResponse.ok) {
    return finalize(safeDeleteFailure(backendResponse));
  }

  return finalize(authEmptyResponse(204));
}
