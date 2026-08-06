import "server-only";

import {
  requestAcademicsBackend,
  requestAcademicsDeleteBackend,
  requestAcademicsMutationBackend,
  type AcademicsMutationMethod,
} from "@/lib/academics/backend";
import type { SuccessParser } from "@/lib/academics/types";
import { readJsonObject } from "@/lib/academics/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";

export async function handleAcademicsGet<T>(
  path: string,
  parser: SuccessParser<T>,
): Promise<Response> {
  return requestAcademicsBackend(path, parser);
}

export async function handleAcademicsMutation<T>(
  request: Request,
  path: string,
  method: AcademicsMutationMethod,
  parser: SuccessParser<T>,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) {
    return parsedBody.error;
  }

  return requestAcademicsMutationBackend({
    path,
    method,
    body: parsedBody.body,
    parseSuccess: parser,
  });
}

/**
 * Deliberately does not call readJsonObject: a DELETE request carries no
 * body and requires no Content-Type, unlike handleAcademicsMutation's
 * POST/PATCH path.
 */
export async function handleAcademicsDelete(
  request: Request,
  path: string,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  return requestAcademicsDeleteBackend(path);
}

/**
 * Forwards only a named allow-list of query params from the incoming
 * request onto the Django path — an absent or empty param is simply
 * omitted rather than forwarded as "" so the backend's own defaults
 * (active-only, unfiltered) apply. Values are passed through as-is: the
 * backend already validates/normalizes them safely (e.g. an unparsable
 * numeric filter yields an empty result rather than a 500), so no
 * duplicate validation is done here.
 */
export function buildAcademicsListPath(
  basePath: string,
  requestUrl: string,
  allowedParams: readonly string[],
): string {
  const incoming = new URL(requestUrl).searchParams;
  const outgoing = new URLSearchParams();

  for (const name of allowedParams) {
    const value = incoming.get(name);
    if (value) {
      outgoing.set(name, value);
    }
  }

  const query = outgoing.toString();
  return query ? `${basePath}?${query}` : basePath;
}
