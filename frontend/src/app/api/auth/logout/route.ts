import { requestDjango } from "@/lib/auth/backend";
import {
  clearAuthCookies,
  readAuthCookies,
} from "@/lib/auth/cookies";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { authEmptyResponse } from "@/lib/auth/responses";
import { parseBackendRefreshResponse } from "@/lib/auth/types";

const EXPECTED_TOKEN_FAILURE_STATUSES = new Set([400, 401, 403]);

function logUnexpectedLogoutFailure(
  operation: "refresh" | "invalidation",
  status: number,
): void {
  if (status < 500 && !EXPECTED_TOKEN_FAILURE_STATUSES.has(status)) {
    console.error(`Django API rejected logout ${operation} unexpectedly.`);
  }
}

export async function POST(request: Request) {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const response = authEmptyResponse();

  try {
    const { access, refresh } = await readAuthCookies();
    let logoutAccess = access;
    let logoutRefresh = refresh;

    if (!logoutAccess && logoutRefresh) {
      const refreshResponse = await requestDjango("/api/auth/refresh/", {
        method: "POST",
        body: { refresh: logoutRefresh },
      });

      if (refreshResponse.ok) {
        const refreshedTokens = parseBackendRefreshResponse(
          refreshResponse.data,
        );

        if (refreshedTokens?.refresh) {
          logoutAccess = refreshedTokens.access;
          logoutRefresh = refreshedTokens.refresh;
        } else {
          console.error(
            "Django API returned an invalid rotated token response during logout.",
          );
        }
      } else {
        logUnexpectedLogoutFailure("refresh", refreshResponse.status);
      }
    }

    if (logoutAccess && logoutRefresh) {
      const logoutResponse = await requestDjango("/api/auth/logout/", {
        method: "POST",
        accessToken: logoutAccess,
        body: { refresh: logoutRefresh },
      });

      if (!logoutResponse.ok) {
        logUnexpectedLogoutFailure("invalidation", logoutResponse.status);
      }
    }
  } catch {
    console.error("Unexpected logout processing failure.");
  } finally {
    clearAuthCookies(response);
  }

  return response;
}
