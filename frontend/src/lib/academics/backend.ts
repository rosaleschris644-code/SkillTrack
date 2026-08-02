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
