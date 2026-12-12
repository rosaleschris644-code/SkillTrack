import "server-only";

import type { NextResponse } from "next/server";

import { getDjangoApiBaseUrl } from "@/lib/auth/config";
import { apiError } from "@/lib/auth/responses";
import type { SafeApiError } from "@/lib/auth/types";

interface DjangoRequestOptions {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  accessToken?: string;
  acceptsJsonMediaType?: (contentType: string) => boolean;
}

export interface DjangoResponse {
  ok: boolean;
  status: number;
  data: unknown;
  failure?: "configuration" | "network";
}

function isJsonResponse(response: Response): boolean {
  const contentType = response.headers.get("content-type")?.toLowerCase();
  return Boolean(
    contentType?.includes("application/json") ||
      contentType?.includes("+json"),
  );
}

export async function requestDjango(
  path: string,
  options: DjangoRequestOptions,
): Promise<DjangoResponse> {
  let url: URL;

  try {
    url = new URL(path, `${getDjangoApiBaseUrl()}/`);
  } catch {
    console.error("Django API server configuration is invalid.");
    return {
      ok: false,
      status: 500,
      data: null,
      failure: "configuration",
    };
  }

  const headers = new Headers({ Accept: "application/json" });
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }
  if (options.accessToken) {
    headers.set("Authorization", `Bearer ${options.accessToken}`);
  }

  try {
    const response = await fetch(url, {
      method: options.method,
      headers,
      body,
      cache: "no-store",
    });

    let data: unknown = null;
    const acceptsJson = options.acceptsJsonMediaType;
    if (response.status !== 204 && (acceptsJson
      ? acceptsJson(response.headers.get("content-type") ?? "")
      : isJsonResponse(response))) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }

    if (response.status >= 500) {
      console.error(
        `Django API returned HTTP ${response.status} for ${options.method} ${path}.`,
      );
    }

    return {
      ok: response.ok,
      status: response.status,
      data,
    };
  } catch {
    console.error(`Django API is unreachable for ${options.method} ${path}.`);
    return {
      ok: false,
      status: 503,
      data: null,
      failure: "network",
    };
  }
}

export function backendFailureResponse(
  response: DjangoResponse,
  fallbackDetail: string,
): NextResponse<SafeApiError> {
  if (response.failure === "configuration") {
    return apiError("Authentication service is not configured.", 500);
  }

  if (response.failure === "network") {
    return apiError("Authentication service is unavailable.", 503);
  }

  const safeStatus = [400, 401, 403, 404, 409, 429].includes(response.status)
    ? response.status
    : 502;

  return apiError(fallbackDetail, safeStatus);
}

export function unexpectedBackendResponse(
  path: string,
): NextResponse<SafeApiError> {
  console.error(`Django API returned an invalid response for ${path}.`);
  return apiError("Authentication service returned an invalid response.", 502);
}
