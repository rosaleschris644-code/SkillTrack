import {
  parseMutationErrors,
  type MutationErrorResult,
} from "@/lib/academics/types";

export type SuccessParser<T> = (value: unknown) => T | null;

export interface StudentPickerRecord {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
}

export const MANAGED_ROLES = ["TEACHER", "STUDENT", "PARENT"] as const;
export type ManagedRole = (typeof MANAGED_ROLES)[number];

export interface AdminUserRecord {
  id: number;
  username: string;
  role: ManagedRole;
  is_active: boolean;
  first_name: string;
  last_name: string;
}

export type AdminUserField =
  | "username"
  | "role"
  | "password"
  | "first_name"
  | "last_name"
  | "is_active";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntegerAtLeast(value: unknown, minimum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minimum
  );
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function parseArray<T>(
  value: unknown,
  parser: SuccessParser<T>,
): T[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const parsed = [];
  for (const item of value) {
    const parsedItem = parser(item);
    if (!parsedItem) {
      return null;
    }
    parsed.push(parsedItem);
  }

  return parsed;
}

export function parseStudentPickerRecord(
  value: unknown,
): StudentPickerRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, username, first_name, last_name } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(username) ||
    !isString(first_name) ||
    !isString(last_name)
  ) {
    return null;
  }

  return { id, username, first_name, last_name };
}

export function parseStudentPickerList(
  value: unknown,
): StudentPickerRecord[] | null {
  return parseArray(value, parseStudentPickerRecord);
}

function isManagedRole(value: unknown): value is ManagedRole {
  return (
    typeof value === "string" &&
    MANAGED_ROLES.some((role) => role === value)
  );
}

export function parseAdminUserRecord(value: unknown): AdminUserRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, username, role, is_active, first_name, last_name } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(username) ||
    !isManagedRole(role) ||
    typeof is_active !== "boolean" ||
    !isString(first_name) ||
    !isString(last_name)
  ) {
    return null;
  }

  return { id, username, role, is_active, first_name, last_name };
}

export function parseAdminUserList(value: unknown): AdminUserRecord[] | null {
  return parseArray(value, parseAdminUserRecord);
}

const ADMIN_USER_FIELDS = new Set<AdminUserField>([
  "username",
  "role",
  "password",
  "first_name",
  "last_name",
  "is_active",
]);

export function parseAdminUserMutationErrors(
  value: unknown,
  fallbackMessage: string,
): MutationErrorResult<AdminUserField> {
  return parseMutationErrors(value, ADMIN_USER_FIELDS, fallbackMessage);
}
