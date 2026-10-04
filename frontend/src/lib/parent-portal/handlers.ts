import "server-only";

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import type { SuccessParser } from "@/lib/parent-portal/types";
import { readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";

export async function handleParentPortalGet<T>(
  path: string,
  parser: SuccessParser<T>,
  passthroughErrorStatuses?: ReadonlySet<number>,
): Promise<Response> {
  return requestParentPortalBackend({
    path,
    method: "GET",
    parseSuccess: parser,
    passthroughErrorStatuses,
  });
}

export async function handleParentPortalMutation<T>(
  request: Request,
  path: string,
  method: "POST" | "PATCH",
  parser: SuccessParser<T>,
  passthroughErrorStatuses?: ReadonlySet<number>,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) {
    return parsedBody.error;
  }

  return requestParentPortalBackend({
    path,
    method,
    body: parsedBody.body,
    parseSuccess: parser,
    passthroughErrorStatuses,
  });
}

export async function handleParentPortalAction<T>(
  request: Request,
  path: string,
  parser: SuccessParser<T>,
  passthroughErrorStatuses?: ReadonlySet<number>,
  parsePassthroughError?: (
    value: unknown,
    status: number,
  ) => unknown | null,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  return requestParentPortalBackend({
    path,
    method: "POST",
    parseSuccess: parser,
    passthroughErrorStatuses,
    parsePassthroughError,
  });
}
