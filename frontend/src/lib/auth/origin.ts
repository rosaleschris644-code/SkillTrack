import "server-only";

import { NextResponse } from "next/server";

import { getAppOrigin } from "@/lib/auth/config";
import { apiError } from "@/lib/auth/responses";
import type { SafeApiError } from "@/lib/auth/types";

const ALLOWED_MISSING_ORIGIN_FETCH_SITES = new Set(["none", "same-origin"]);

export function validateMutationOrigin(
  request: Request,
): NextResponse<SafeApiError> | null {
  let expectedOrigin: string;

  try {
    expectedOrigin = getAppOrigin();
  } catch {
    console.error("Frontend application origin configuration is invalid.");
    return apiError("Authentication service is not configured.", 500);
  }

  const requestOrigin = request.headers.get("origin");
  if (requestOrigin) {
    try {
      const parsedOrigin = new URL(requestOrigin);
      const isOriginOnly = parsedOrigin.href === `${parsedOrigin.origin}/`;

      if (!isOriginOnly || parsedOrigin.origin !== expectedOrigin) {
        return apiError("Forbidden.", 403);
      }
    } catch {
      return apiError("Forbidden.", 403);
    }

    return null;
  }

  // Non-browser clients may omit Origin. Browser requests that identify as
  // cross-site are still rejected, while same-origin and direct tools remain
  // compatible with local verification.
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite && !ALLOWED_MISSING_ORIGIN_FETCH_SITES.has(fetchSite)) {
    return apiError("Forbidden.", 403);
  }

  return null;
}
