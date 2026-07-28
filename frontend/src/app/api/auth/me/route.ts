import {
  backendFailureResponse,
  requestDjango,
  unexpectedBackendResponse,
} from "@/lib/auth/backend";
import { readAuthCookies } from "@/lib/auth/cookies";
import { apiError, authJsonResponse } from "@/lib/auth/responses";
import { parseSafeUser } from "@/lib/auth/types";

export async function GET() {
  const { access } = await readAuthCookies();
  if (!access) {
    return apiError("Authentication required.", 401);
  }

  const backendResponse = await requestDjango("/api/auth/me/", {
    method: "GET",
    accessToken: access,
  });

  if (!backendResponse.ok) {
    if ([401, 403].includes(backendResponse.status)) {
      return apiError("Authentication required.", 401);
    }

    return backendFailureResponse(
      backendResponse,
      "Unable to load the current user.",
    );
  }

  const user = parseSafeUser(backendResponse.data);
  if (!user) {
    return unexpectedBackendResponse("GET /api/auth/me/");
  }

  return authJsonResponse(user);
}
