import "server-only";

import { requestAcademicsBackend } from "@/lib/academics/backend";
import type { SuccessParser } from "@/lib/academics/types";

export async function handleAcademicsGet<T>(
  path: string,
  parser: SuccessParser<T>,
): Promise<Response> {
  return requestAcademicsBackend(path, parser);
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
