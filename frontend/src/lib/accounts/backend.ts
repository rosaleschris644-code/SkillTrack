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
import { apiError, authJsonResponse } from "@/lib/auth/responses";
import { parseBackendRefreshResponse } from "@/lib/auth/types";
import type { SuccessParser } from "@/lib/accounts/types";

export type AccountsMethod = "GET" | "POST" | "PATCH";

interface AccountsBackendRequest<T> {
  path: string;
  method: AccountsMethod;
  body?: Record<string, unknown> | FormData;
  parseSuccess: SuccessParser<T>;
  // Statuses whose sanitized JSON body should reach the caller as-is — e.g.
  // a 400 with field errors a create/status form needs to display. Every
  // other status keeps the generic messages below unchanged.
  passthroughErrorStatuses?: ReadonlySet<number>;
  // Admin user creation may return Django password-policy messages under the
  // top-level `password` field. This remains opt-in so every other accounts
  // request keeps the default sensitive-key rejection.
  allowPasswordValidationError?: boolean;
  typedPassthroughErrorStatuses?: ReadonlySet<number>;
  parsePassthroughError?: (
    status: number,
    value: unknown,
  ) => unknown | null;
}

type RefreshResult =
  | { kind: "success"; access: string; refresh?: string }
  | { kind: "authentication" }
  | { kind: "unavailable" }
  | { kind: "invalid" };

const FORBIDDEN_ERROR_KEYS = /(password|token|cookie|authorization|secret)/i;
const SAFE_ERROR_KEY = /^[A-Za-z0-9_.-]{1,80}$/;
interface ErrorSanitizerOptions {
  allowPasswordValidationError: boolean;
  submittedPassword: string | null;
}

function sanitizeErrorJson(
  value: unknown,
  options: ErrorSanitizerOptions,
  depth = 0,
): unknown | undefined {
  if (depth > 5) {
    return undefined;
  }
  if (
    value === null ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return value;
  }
  if (typeof value === "string" && value.length <= 1000) {
    if (options.submittedPassword && value === options.submittedPassword) {
      return undefined;
    }
    if (options.submittedPassword && value.includes(options.submittedPassword)) {
      return value.split(options.submittedPassword).join("[redacted]");
    }
    return value;
  }
  if (Array.isArray(value) && value.length <= 100) {
    const sanitized = value.map((item) =>
      sanitizeErrorJson(item, options, depth + 1),
    );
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
      const isAllowedPasswordField =
        depth === 0 &&
        options.allowPasswordValidationError &&
        key === "password";
      if (
        !SAFE_ERROR_KEY.test(key) ||
        (FORBIDDEN_ERROR_KEYS.test(key) && !isAllowedPasswordField)
      ) {
        return undefined;
      }
      const sanitized = sanitizeErrorJson(item, options, depth + 1);
      if (sanitized === undefined) {
        return undefined;
      }
      result[key] = sanitized;
    }
    return result;
  }

  return undefined;
}

async function refreshAccountsSession(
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

function safeBackendFailure<T>(
  response: DjangoResponse,
  request: AccountsBackendRequest<T>,
): Response {
  if (response.failure || response.status >= 500) {
    return apiError(
      "SkillTrack is temporarily unavailable. Please try again.",
      503,
    );
  }
  if (request.passthroughErrorStatuses?.has(response.status)) {
    if (request.typedPassthroughErrorStatuses?.has(response.status)) {
      const error = request.parsePassthroughError?.(
        response.status,
        response.data,
      );
      return error
        ? authJsonResponse(error, { status: response.status })
        : apiError("SkillTrack returned an invalid response.", 502);
    }
    const submittedPassword =
      request.allowPasswordValidationError &&
      !(request.body instanceof FormData) &&
      typeof request.body?.password === "string" &&
      request.body.password.length > 0
        ? request.body.password
        : null;
    const error = sanitizeErrorJson(response.data, {
      allowPasswordValidationError:
        request.allowPasswordValidationError === true,
      submittedPassword,
    });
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

export async function requestAccountsBackend<T>(
  request: AccountsBackendRequest<T>,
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
    const refreshResult = await refreshAccountsSession(refresh);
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
    const refreshResult = await refreshAccountsSession(refresh);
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

  const parsed = request.parseSuccess(backendResponse.data);
  if (!parsed) {
    return finalize(
      apiError("SkillTrack returned an invalid response.", 502),
    );
  }

  return finalize(authJsonResponse(parsed, { status: backendResponse.status }));
}
