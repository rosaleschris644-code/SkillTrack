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
import {
  apiError,
  authEmptyResponse,
  authJsonResponse,
} from "@/lib/auth/responses";
import { parseBackendRefreshResponse } from "@/lib/auth/types";
import type { SuccessParser } from "@/lib/assessments/types";

export type AssessmentMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface AssessmentBackendRequest<T> {
  path: string;
  method: AssessmentMethod;
  body?: Record<string, unknown> | FormData;
  parseSuccess?: SuccessParser<T>;
  expectsEmpty?: boolean;
  // Statuses whose sanitized JSON body should reach the caller as-is, for
  // routes whose contract depends on a machine-readable code in that body
  // (e.g. the student result "not submitted yet" 404, or a submit conflict).
  // Every other route keeps the generic messages below unchanged.
  passthroughErrorStatuses?: ReadonlySet<number>;
  parsePassthroughError?: (
    value: unknown,
    status: number,
  ) => unknown | null;
  // Strictly parsed error bodies may be preserved even for selected 5xx
  // domain responses. This remains opt-in so ordinary upstream failures keep
  // the generic service-unavailable boundary.
  typedPassthroughErrorStatuses?: ReadonlySet<number>;
  expectedSuccessStatuses?: ReadonlySet<number>;
}

type RefreshResult =
  | { kind: "success"; access: string; refresh?: string }
  | { kind: "authentication" }
  | { kind: "unavailable" }
  | { kind: "invalid" };

const FORBIDDEN_ERROR_KEYS = /(password|token|cookie|authorization|secret)/i;
const SAFE_ERROR_KEY = /^[A-Za-z0-9_.-]{1,80}$/;

function sanitizeErrorJson(
  value: unknown,
  depth = 0,
): unknown | undefined {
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

async function refreshAssessmentSession(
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
  return clearAuthCookies(
    apiError("Authentication required.", 401),
  );
}

function safeBackendFailure<T>(
  response: DjangoResponse,
  request: AssessmentBackendRequest<T>,
): Response {
  if (response.failure) {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  if (request.typedPassthroughErrorStatuses?.has(response.status)) {
    const parsedError = request.parsePassthroughError?.(
      response.data,
      response.status,
    );
    if (parsedError !== null && parsedError !== undefined) {
      return authJsonResponse(parsedError, { status: response.status });
    }
    return response.status === 503
      ? apiError(
          "SkillTrack is temporarily unavailable. Please try again.",
          503,
        )
      : apiError("SkillTrack returned an invalid response.", 502);
  }
  if (response.status >= 500) {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  if (request.passthroughErrorStatuses?.has(response.status)) {
    const error = sanitizeErrorJson(response.data);
    if (error !== undefined) {
      const parsedError = request.parsePassthroughError
        ? request.parsePassthroughError(error, response.status)
        : error;
      if (parsedError !== null) {
        return authJsonResponse(parsedError, { status: response.status });
      }
    }
    // A strict route parser may reject Django's intentionally generic 404 for
    // a missing or non-owned resource. Preserve the safe status without
    // forwarding any unrecognized backend body.
    if (response.status === 404) {
      return apiError("Not found.", 404);
    }
    if (response.status !== 403) {
      return apiError("SkillTrack returned an invalid response.", 502);
    }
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
  request: AssessmentBackendRequest<T>,
): Response {
  if (
    request.expectedSuccessStatuses &&
    !request.expectedSuccessStatuses.has(response.status)
  ) {
    return apiError("SkillTrack returned an invalid response.", 502);
  }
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

export async function requestAssessmentBackend<T>(
  request: AssessmentBackendRequest<T>,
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
    const refreshResult = await refreshAssessmentSession(refresh);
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
    const refreshResult = await refreshAssessmentSession(refresh);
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
