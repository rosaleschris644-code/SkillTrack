import {
  parseAccountSetupInvitationMutationErrors,
  parseAccountSetupInvitationRecord,
  parseAccountSetupMutationErrors,
  parseAccountSetupTokenIssueRecord,
  parseAdminUserList,
  parseAdminUserMutationErrors,
  parseAdminUserRecord,
  parseStudentPickerList,
  type AccountSetupField,
  type AccountSetupInvitationField,
  type AccountSetupInvitationRecord,
  type AccountSetupTokenIssueRecord,
  type AdminUserField,
  type AdminUserRecord,
  type ManagedRole,
  type StudentPickerRecord,
} from "@/lib/accounts/types";

export type AccountSetupMutationResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      fieldErrors: Partial<Record<AccountSetupField, string>>;
      nonFieldError: string | null;
    };

export type AccountSetupCompletionResult =
  | { ok: true; status: 204 }
  | {
      ok: false;
      status: number;
      fieldErrors: Partial<Record<AccountSetupField, string>>;
      nonFieldError: string | null;
    };

const ACCOUNT_SETUP_MUTATION_FALLBACK =
  "We could not complete account setup. Please try again.";

async function accountSetupFailure(
  response: Response,
): Promise<Extract<AccountSetupCompletionResult, { ok: false }>> {
  let errorValue: unknown = null;
  try {
    errorValue = await response.json();
  } catch {
    // The typed parser supplies the safe fallback below.
  }
  const { fieldErrors, nonFieldError } = parseAccountSetupMutationErrors(
    errorValue,
    ACCOUNT_SETUP_MUTATION_FALLBACK,
  );
  return { ok: false, status: response.status, fieldErrors, nonFieldError };
}

export type StudentPickerResult =
  | { ok: true; status: number; data: StudentPickerRecord[] }
  | { ok: false; status: number };

export async function loadStudentPicker(
  signal: AbortSignal,
): Promise<StudentPickerResult> {
  const response = await fetch("/api/auth/students", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    return { ok: false, status: response.status };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: 502 };
  }

  const data = parseStudentPickerList(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}

export interface AdminUserListFilters {
  search?: string;
  role?: ManagedRole;
  status?: "active" | "inactive";
}

export type AdminUserListResult =
  | { ok: true; status: number; data: AdminUserRecord[] }
  | { ok: false; status: number };

function buildAdminUserListQuery(filters: AdminUserListFilters): string {
  const params = new URLSearchParams();
  if (filters.search) {
    params.set("search", filters.search);
  }
  if (filters.role) {
    params.set("role", filters.role);
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export async function loadAdminUsers(
  filters: AdminUserListFilters,
  signal: AbortSignal,
): Promise<AdminUserListResult> {
  const response = await fetch(
    `/api/admin/users${buildAdminUserListQuery(filters)}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
    },
  );

  if (!response.ok) {
    return { ok: false, status: response.status };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: 502 };
  }

  const data = parseAdminUserList(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}

export type AdminUserMutationResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      fieldErrors: Partial<Record<AdminUserField, string>>;
      nonFieldError: string | null;
    };

const ADMIN_USER_MUTATION_FALLBACK =
  "We could not complete this request. Please try again.";

async function requestAdminUserMutation(
  path: string,
  method: "POST" | "PATCH",
  body: object,
  signal: AbortSignal,
): Promise<AdminUserMutationResult<AdminUserRecord>> {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let errorValue: unknown = null;
    try {
      errorValue = await response.json();
    } catch {
      // No JSON body; parseAdminUserMutationErrors falls back to the
      // generic message below.
    }
    const { fieldErrors, nonFieldError } = parseAdminUserMutationErrors(
      errorValue,
      ADMIN_USER_MUTATION_FALLBACK,
    );
    return { ok: false, status: response.status, fieldErrors, nonFieldError };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: ADMIN_USER_MUTATION_FALLBACK,
    };
  }

  const data = parseAdminUserRecord(value);
  return data
    ? { ok: true, status: response.status, data }
    : {
        ok: false,
        status: 502,
        fieldErrors: {},
        nonFieldError: ADMIN_USER_MUTATION_FALLBACK,
      };
}

export interface AdminUserCreateInput {
  username: string;
  role: ManagedRole;
  password: string;
  first_name?: string;
  last_name?: string;
  email?: string;
}

export function createAdminUser(
  input: AdminUserCreateInput,
  signal: AbortSignal,
): Promise<AdminUserMutationResult<AdminUserRecord>> {
  return requestAdminUserMutation("/api/admin/users", "POST", input, signal);
}

export function updateAdminUserStatus(
  userId: number,
  isActive: boolean,
  signal: AbortSignal,
): Promise<AdminUserMutationResult<AdminUserRecord>> {
  return requestAdminUserMutation(
    `/api/admin/users/${userId}/status`,
    "PATCH",
    { is_active: isActive },
    signal,
  );
}

export function updateAdminUserEmail(
  userId: number,
  email: string,
  signal: AbortSignal,
): Promise<AdminUserMutationResult<AdminUserRecord>> {
  return requestAdminUserMutation(
    `/api/admin/users/${userId}/email`,
    "PATCH",
    { email },
    signal,
  );
}

export type AccountSetupInvitationResult =
  | { ok: true; status: number; data: AccountSetupInvitationRecord }
  | {
      ok: false;
      status: number;
      fieldErrors: Partial<Record<AccountSetupInvitationField, string>>;
      nonFieldError: string | null;
    };

const ACCOUNT_SETUP_INVITATION_FALLBACK =
  "We could not send the setup invitation. Please try again.";

export async function sendAdminAccountSetupInvitation(
  userId: number,
  signal: AbortSignal,
): Promise<AccountSetupInvitationResult> {
  const response = await fetch(
    `/api/admin/users/${userId}/setup-invitation`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    },
  );

  if (!response.ok) {
    let errorValue: unknown = null;
    try {
      errorValue = await response.json();
    } catch {
      // The strict parser supplies the generic fallback below.
    }
    const { fieldErrors, nonFieldError } =
      parseAccountSetupInvitationMutationErrors(
        errorValue,
        ACCOUNT_SETUP_INVITATION_FALLBACK,
      );
    return { ok: false, status: response.status, fieldErrors, nonFieldError };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: ACCOUNT_SETUP_INVITATION_FALLBACK,
    };
  }

  const data = parseAccountSetupInvitationRecord(value);
  return data
    ? { ok: true, status: response.status, data }
    : {
        ok: false,
        status: 502,
        fieldErrors: {},
        nonFieldError: ACCOUNT_SETUP_INVITATION_FALLBACK,
      };
}

export async function issueAdminAccountSetupToken(
  userId: number,
  signal: AbortSignal,
): Promise<AccountSetupMutationResult<AccountSetupTokenIssueRecord>> {
  const response = await fetch(`/api/admin/users/${userId}/setup-token`, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });

  if (!response.ok) {
    return accountSetupFailure(response);
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: ACCOUNT_SETUP_MUTATION_FALLBACK,
    };
  }

  const data = parseAccountSetupTokenIssueRecord(value);
  return data
    ? { ok: true, status: response.status, data }
    : {
        ok: false,
        status: 502,
        fieldErrors: {},
        nonFieldError: ACCOUNT_SETUP_MUTATION_FALLBACK,
      };
}

export interface AccountSetupCompletionInput {
  token: string;
  password: string;
}

export async function completeAccountSetup(
  input: AccountSetupCompletionInput,
  signal: AbortSignal,
): Promise<AccountSetupCompletionResult> {
  const response = await fetch("/api/auth/setup/complete", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: input.token, password: input.password }),
  });

  if (!response.ok) {
    return accountSetupFailure(response);
  }

  return response.status === 204
    ? { ok: true, status: 204 }
    : {
        ok: false,
        status: 502,
        fieldErrors: {},
        nonFieldError: ACCOUNT_SETUP_MUTATION_FALLBACK,
      };
}
