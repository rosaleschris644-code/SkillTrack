import "server-only";

import { requestAccountsBackend } from "@/lib/accounts/backend";
import { buildAccountsListPath } from "@/lib/accounts/handlers";
import { readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { authJsonResponse } from "@/lib/auth/responses";
import {
  parseAdminParentLearnerLink,
  parseAdminParentLearnerLinkDuplicate,
  parseAdminParentLearnerLinkFilterErrors,
  parseAdminParentLearnerLinkList,
  parseAdminParentLearnerLinkValidationErrors,
} from "@/lib/admin-parent-links/types";

const DJANGO_LINKS_PATH = "/api/parent/admin/links/";
const BAD_REQUEST = new Set([400]);
const CREATE_ERRORS = new Set([400, 409]);

function fieldError(field: string, message: string): Response {
  return authJsonResponse({ [field]: [message] }, { status: 400 });
}

function isPositiveId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function exactKeys(body: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(body).length === expected.length &&
    expected.every((key) => Object.hasOwn(body, key));
}

export function handleAdminParentLinksGet(request: Request): Promise<Response> {
  return requestAccountsBackend({
    path: buildAccountsListPath(DJANGO_LINKS_PATH, request.url, ["verified"]),
    method: "GET",
    parseSuccess: parseAdminParentLearnerLinkList,
    passthroughErrorStatuses: BAD_REQUEST,
    typedPassthroughErrorStatuses: BAD_REQUEST,
    parsePassthroughError: (_status, value) =>
      parseAdminParentLearnerLinkFilterErrors(value),
  });
}

export async function handleAdminParentLinkCreate(request: Request): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const parsed = await readJsonObject(request);
  if (parsed.error) return parsed.error;
  const { body } = parsed;
  if (!exactKeys(body, ["parent_id", "student_id"])) {
    return fieldError("non_field_errors", "Submit only parent_id and student_id.");
  }
  if (!isPositiveId(body.parent_id)) {
    return fieldError("parent_id", "Select a valid Parent account.");
  }
  if (!isPositiveId(body.student_id)) {
    return fieldError("student_id", "Select a valid Student account.");
  }
  return requestAccountsBackend({
    path: DJANGO_LINKS_PATH,
    method: "POST",
    body: { parent_id: body.parent_id, student_id: body.student_id },
    parseSuccess: parseAdminParentLearnerLink,
    passthroughErrorStatuses: CREATE_ERRORS,
    typedPassthroughErrorStatuses: CREATE_ERRORS,
    parsePassthroughError: (status, value) => status === 409
      ? parseAdminParentLearnerLinkDuplicate(value)
      : status === 400
        ? parseAdminParentLearnerLinkValidationErrors(value)
        : null,
  });
}

export async function handleAdminParentLinkVerification(
  request: Request,
  linkId: number,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const parsed = await readJsonObject(request);
  if (parsed.error) return parsed.error;
  const { body } = parsed;
  if (!exactKeys(body, ["is_verified"])) {
    return fieldError("non_field_errors", "Submit only is_verified.");
  }
  if (typeof body.is_verified !== "boolean") {
    return fieldError("is_verified", "Use true or false.");
  }
  return requestAccountsBackend({
    path: `/api/parent/admin/links/${linkId}/verification/`,
    method: "PATCH",
    body: { is_verified: body.is_verified },
    parseSuccess: parseAdminParentLearnerLink,
    passthroughErrorStatuses: BAD_REQUEST,
    typedPassthroughErrorStatuses: BAD_REQUEST,
    parsePassthroughError: (_status, value) =>
      parseAdminParentLearnerLinkValidationErrors(value),
  });
}
