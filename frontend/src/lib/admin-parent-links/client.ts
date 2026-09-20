import {
  parseAdminParentLearnerLink,
  parseAdminParentLearnerLinkDuplicate,
  parseAdminParentLearnerLinkFilterErrors,
  parseAdminParentLearnerLinkList,
  parseAdminParentLearnerLinkValidationErrors,
  type AdminParentLearnerLink,
  type AdminParentLearnerLinkCreateInput,
  type AdminParentLearnerLinkDuplicate,
  type AdminParentLearnerLinkFilterErrors,
  type AdminParentLearnerLinkValidationErrors,
  type SuccessParser,
} from "@/lib/admin-parent-links/types";

export type AdminParentLearnerLinkResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      kind: "validation";
      status: 400;
      errors: AdminParentLearnerLinkValidationErrors | AdminParentLearnerLinkFilterErrors;
    }
  | {
      ok: false;
      kind: "duplicate";
      status: 409;
      data: AdminParentLearnerLinkDuplicate;
    }
  | { ok: false; kind: "failure"; status: number; message: string };

export interface AdminParentLearnerLinkFilter {
  verified?: boolean;
}

const FAILURE_MESSAGE = "We could not complete this request. Please try again.";

async function request<T>(
  path: string,
  method: "GET" | "POST" | "PATCH",
  parser: SuccessParser<T>,
  expectedStatus: number,
  signal: AbortSignal,
  body?: object,
  errorMode: "mutation" | "filter" = "mutation",
  allowDuplicate = false,
): Promise<AdminParentLearnerLinkResult<T>> {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal,
    ...(body === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      kind: "failure",
      status: response.ok ? 502 : response.status,
      message: FAILURE_MESSAGE,
    };
  }

  if (response.status === expectedStatus) {
    const data = parser(value);
    return data
      ? { ok: true, status: response.status, data }
      : { ok: false, kind: "failure", status: 502, message: FAILURE_MESSAGE };
  }
  if (response.status === 400) {
    const errors = errorMode === "filter"
      ? parseAdminParentLearnerLinkFilterErrors(value)
      : parseAdminParentLearnerLinkValidationErrors(value);
    return errors
      ? { ok: false, kind: "validation", status: 400, errors }
      : { ok: false, kind: "failure", status: 502, message: FAILURE_MESSAGE };
  }
  if (response.status === 409 && allowDuplicate) {
    const data = parseAdminParentLearnerLinkDuplicate(value);
    return data
      ? { ok: false, kind: "duplicate", status: 409, data }
      : { ok: false, kind: "failure", status: 502, message: FAILURE_MESSAGE };
  }
  return {
    ok: false,
    kind: "failure",
    status: response.ok ? 502 : response.status,
    message: FAILURE_MESSAGE,
  };
}

export function loadAdminParentLearnerLinks(
  filter: AdminParentLearnerLinkFilter,
  signal: AbortSignal,
): Promise<AdminParentLearnerLinkResult<AdminParentLearnerLink[]>> {
  const query = filter.verified === undefined
    ? ""
    : `?verified=${filter.verified ? "true" : "false"}`;
  return request(
    `/api/admin/parent-links${query}`,
    "GET",
    parseAdminParentLearnerLinkList,
    200,
    signal,
    undefined,
    "filter",
  );
}

export function createAdminParentLearnerLink(
  input: AdminParentLearnerLinkCreateInput,
  signal: AbortSignal,
): Promise<AdminParentLearnerLinkResult<AdminParentLearnerLink>> {
  return request(
    "/api/admin/parent-links",
    "POST",
    parseAdminParentLearnerLink,
    201,
    signal,
    { parent_id: input.parent_id, student_id: input.student_id },
    "mutation",
    true,
  );
}

export function setAdminParentLearnerLinkVerified(
  linkId: number,
  isVerified: boolean,
  signal: AbortSignal,
): Promise<AdminParentLearnerLinkResult<AdminParentLearnerLink>> {
  return request(
    `/api/admin/parent-links/${linkId}/verification`,
    "PATCH",
    parseAdminParentLearnerLink,
    200,
    signal,
    { is_verified: isVerified },
  );
}
