import "server-only";

import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { apiError } from "@/lib/auth/responses";
import type {
  SuccessParser,
} from "@/lib/assessments/types";
import { readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";

export async function handleAssessmentGet<T>(
  path: string,
  parser: SuccessParser<T>,
  passthroughErrorStatuses?: ReadonlySet<number>,
  parsePassthroughError?: (
    value: unknown,
    status: number,
  ) => unknown | null,
): Promise<Response> {
  return requestAssessmentBackend({
    path,
    method: "GET",
    parseSuccess: parser,
    passthroughErrorStatuses,
    parsePassthroughError,
  });
}

export async function handleAssessmentMutation<T>(
  request: Request,
  path: string,
  method: "POST" | "PUT" | "PATCH",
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

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) {
    return parsedBody.error;
  }

  return requestAssessmentBackend({
    path,
    method,
    body: parsedBody.body,
    parseSuccess: parser,
    passthroughErrorStatuses,
    parsePassthroughError,
  });
}

export async function handleAssessmentDelete(
  request: Request,
  path: string,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  return requestAssessmentBackend({
    path,
    method: "DELETE",
    expectsEmpty: true,
  });
}

export async function handleAssessmentAction<T>(
  request: Request,
  path: string,
  parser: SuccessParser<T>,
  passthroughErrorStatuses?: ReadonlySet<number>,
  parsePassthroughError?: SuccessParser<unknown>,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  return requestAssessmentBackend({
    path,
    method: "POST",
    parseSuccess: parser,
    passthroughErrorStatuses,
    parsePassthroughError,
  });
}

export async function handleAssessmentEmptyBodyAction<T>(
  request: Request,
  path: string,
  parser: SuccessParser<T>,
  passthroughErrorStatuses?: ReadonlySet<number>,
  parsePassthroughError?: (
    value: unknown,
    status: number,
  ) => unknown | null,
  expectedSuccessStatuses?: ReadonlySet<number>,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) return parsedBody.error;
  if (Object.keys(parsedBody.body).length !== 0) {
    return apiError("This request has unknown fields.", 400);
  }

  return requestAssessmentBackend({
    path,
    method: "POST",
    body: {},
    parseSuccess: parser,
    passthroughErrorStatuses,
    parsePassthroughError,
    expectedSuccessStatuses,
  });
}
