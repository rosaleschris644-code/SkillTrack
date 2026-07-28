import {
  backendFailureResponse,
  requestDjango,
  unexpectedBackendResponse,
} from "@/lib/auth/backend";
import { setLoginCookies } from "@/lib/auth/cookies";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError, authJsonResponse } from "@/lib/auth/responses";
import { parseBackendLoginResponse } from "@/lib/auth/types";

interface LoginRequestBody {
  username?: unknown;
  password?: unknown;
}

export async function POST(request: Request) {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  let body: LoginRequestBody;
  try {
    body = (await request.json()) as LoginRequestBody;
  } catch {
    return apiError("A valid JSON request body is required.", 400);
  }

  if (
    typeof body.username !== "string" ||
    body.username.trim().length === 0 ||
    typeof body.password !== "string" ||
    body.password.length === 0
  ) {
    return apiError("Username and password are required.", 400);
  }

  const backendResponse = await requestDjango("/api/auth/login/", {
    method: "POST",
    body: {
      username: body.username.trim(),
      password: body.password,
    },
  });

  if (!backendResponse.ok) {
    if ([400, 401].includes(backendResponse.status)) {
      return apiError("Invalid username or password.", 401);
    }

    return backendFailureResponse(
      backendResponse,
      "Unable to complete authentication.",
    );
  }

  const loginResponse = parseBackendLoginResponse(backendResponse.data);
  if (!loginResponse) {
    return unexpectedBackendResponse("POST /api/auth/login/");
  }

  return setLoginCookies(
    authJsonResponse(loginResponse.user),
    loginResponse.access,
    loginResponse.refresh,
  );
}
