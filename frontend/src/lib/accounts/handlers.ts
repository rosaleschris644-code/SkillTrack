import "server-only";

import { requestAccountsBackend } from "@/lib/accounts/backend";
import type { SuccessParser } from "@/lib/accounts/types";
import { readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";

export async function handleAccountsGet<T>(
  path: string,
  parser: SuccessParser<T>,
): Promise<Response> {
  return requestAccountsBackend({ path, method: "GET", parseSuccess: parser });
}

export async function handleAccountsMutation<T>(
  request: Request,
  path: string,
  method: "POST" | "PATCH",
  parser: SuccessParser<T>,
  passthroughErrorStatuses?: ReadonlySet<number>,
  options: { allowPasswordValidationError?: boolean } = {},
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) {
    return parsedBody.error;
  }

  return requestAccountsBackend({
    path,
    method,
    body: parsedBody.body,
    parseSuccess: parser,
    passthroughErrorStatuses,
    allowPasswordValidationError:
      options.allowPasswordValidationError === true,
  });
}

/**
 * Forwards only a named allow-list of query params from the incoming
 * request onto the Django path — an absent or empty param is simply
 * omitted rather than forwarded as "" so the backend's own defaults
 * apply. Mirrors academics' buildAcademicsListPath.
 */
export function buildAccountsListPath(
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
