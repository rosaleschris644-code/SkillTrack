import "server-only";

import { NextResponse } from "next/server";

import type { SafeApiError } from "@/lib/auth/types";

function withNoStore(init: ResponseInit = {}): ResponseInit {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store");

  return { ...init, headers };
}

export function authJsonResponse<T>(
  body: T,
  init: ResponseInit = {},
): NextResponse<T> {
  return NextResponse.json(body, withNoStore(init));
}

export function authEmptyResponse(
  status = 204,
  init: Omit<ResponseInit, "status"> = {},
): Response {
  return new Response(null, withNoStore({ ...init, status }));
}

export function apiError(
  detail: string,
  status: number,
): NextResponse<SafeApiError> {
  return authJsonResponse({ detail }, { status });
}
