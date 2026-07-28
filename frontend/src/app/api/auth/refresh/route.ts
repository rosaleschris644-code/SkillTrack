import {
  backendFailureResponse,
  requestDjango,
  unexpectedBackendResponse,
} from "@/lib/auth/backend";
import {
  clearAuthCookies,
  readAuthCookies,
  replaceRefreshedCookies,
} from "@/lib/auth/cookies";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError, authEmptyResponse } from "@/lib/auth/responses";
import { parseBackendRefreshResponse } from "@/lib/auth/types";

export async function POST(request: Request) {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const { refresh } = await readAuthCookies();
  if (!refresh) {
    return apiError("Refresh token is missing.", 401);
  }

  const backendResponse = await requestDjango("/api/auth/refresh/", {
    method: "POST",
    body: { refresh },
  });

  if (!backendResponse.ok) {
    if ([400, 401, 403].includes(backendResponse.status)) {
      await clearAuthCookies();
      return apiError("Your session could not be refreshed.", 401);
    }

    return backendFailureResponse(
      backendResponse,
      "Unable to refresh the session.",
    );
  }

  const refreshResponse = parseBackendRefreshResponse(backendResponse.data);
  if (!refreshResponse) {
    return unexpectedBackendResponse("POST /api/auth/refresh/");
  }

  await replaceRefreshedCookies(
    refreshResponse.access,
    refreshResponse.refresh,
  );

  return authEmptyResponse();
}
