export const SKILLTRACK_ROLES = [
  "ADMIN",
  "TEACHER",
  "STUDENT",
  "PARENT",
] as const;

export type SkillTrackRole = (typeof SKILLTRACK_ROLES)[number];

export interface SafeUser {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  role: SkillTrackRole;
}

export interface BackendLoginResponse {
  access: string;
  refresh: string;
  user: SafeUser;
}

export interface BackendRefreshResponse {
  access: string;
  refresh?: string;
}

export interface SafeApiError {
  detail: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isSkillTrackRole(value: unknown): value is SkillTrackRole {
  return (
    typeof value === "string" &&
    SKILLTRACK_ROLES.some((role) => role === value)
  );
}

export function parseSafeUser(value: unknown): SafeUser | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, username, first_name, last_name, role } = value;
  if (
    typeof id !== "number" ||
    !Number.isInteger(id) ||
    id < 1 ||
    !isNonEmptyString(username) ||
    typeof first_name !== "string" ||
    typeof last_name !== "string" ||
    !isSkillTrackRole(role)
  ) {
    return null;
  }

  return { id, username, first_name, last_name, role };
}

export function parseBackendLoginResponse(
  value: unknown,
): BackendLoginResponse | null {
  if (!isRecord(value)) {
    return null;
  }

  const user = parseSafeUser(value.user);
  if (
    !isNonEmptyString(value.access) ||
    !isNonEmptyString(value.refresh) ||
    !user
  ) {
    return null;
  }

  return {
    access: value.access,
    refresh: value.refresh,
    user,
  };
}

export function parseBackendRefreshResponse(
  value: unknown,
): BackendRefreshResponse | null {
  if (!isRecord(value) || !isNonEmptyString(value.access)) {
    return null;
  }

  if (value.refresh !== undefined && !isNonEmptyString(value.refresh)) {
    return null;
  }

  return {
    access: value.access,
    ...(value.refresh ? { refresh: value.refresh } : {}),
  };
}
