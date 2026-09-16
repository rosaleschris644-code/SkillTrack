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
  email: string;
}

export interface AccountSetupTokenIssueRecord {
  token: string;
  expires_at: string;
}

export interface AccountSetupInvitationRecord {
  expires_at: string;
}

export type AccountSetupField = "token" | "password";
export type AccountSetupInvitationField = "email";

export type AdminUserField =
  | "username"
  | "role"
  | "password"
  | "first_name"
  | "last_name"
  | "is_active"
  | "email";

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

function isValidIsoDateTime(value: string): boolean {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  if (!match) {
    return false;
  }

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];

  return (
    year >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth[month - 1] &&
    hour >= 0 &&
    hour <= 23 &&
    minute >= 0 &&
    minute <= 59 &&
    second >= 0 &&
    second <= 59 &&
    Number.isFinite(Date.parse(value))
  );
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

  const { id, username, role, is_active, first_name, last_name, email } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(username) ||
    !isManagedRole(role) ||
    typeof is_active !== "boolean" ||
    !isString(first_name) ||
    !isString(last_name) ||
    !isString(email)
  ) {
    return null;
  }

  return { id, username, role, is_active, first_name, last_name, email };
}

export function parseAdminUserList(value: unknown): AdminUserRecord[] | null {
  return parseArray(value, parseAdminUserRecord);
}

export function parseAccountSetupTokenIssueRecord(
  value: unknown,
): AccountSetupTokenIssueRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { token, expires_at } = value;
  if (
    !isString(token) ||
    token.trim().length === 0 ||
    !isString(expires_at) ||
    !isValidIsoDateTime(expires_at)
  ) {
    return null;
  }

  return { token, expires_at };
}

export function parseAccountSetupInvitationRecord(
  value: unknown,
): AccountSetupInvitationRecord | null {
  if (!isRecord(value) || Object.keys(value).length !== 1) {
    return null;
  }

  const { expires_at } = value;
  if (!isString(expires_at) || !isValidIsoDateTime(expires_at)) {
    return null;
  }

  return { expires_at };
}

const ADMIN_USER_FIELDS = new Set<AdminUserField>([
  "username",
  "role",
  "password",
  "first_name",
  "last_name",
  "is_active",
  "email",
]);

export function parseAdminUserMutationErrors(
  value: unknown,
  fallbackMessage: string,
): MutationErrorResult<AdminUserField> {
  return parseMutationErrors(value, ADMIN_USER_FIELDS, fallbackMessage);
}

const ACCOUNT_SETUP_FIELDS = new Set<AccountSetupField>([
  "token",
  "password",
]);

function firstAccountSetupErrorMessage(value: unknown): string | null {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    typeof value[0] !== "string" ||
    value[0].length === 0 ||
    value[0].length > 300
  ) {
    return null;
  }
  return value[0];
}

export function parseAccountSetupMutationErrors(
  value: unknown,
  fallbackMessage: string,
): MutationErrorResult<AccountSetupField> {
  const fallback = { fieldErrors: {}, nonFieldError: fallbackMessage };
  if (!isRecord(value)) {
    return fallback;
  }

  const entries = Object.entries(value);
  if (entries.length === 1 && entries[0][0] === "detail") {
    const detail = entries[0][1];
    return typeof detail === "string" &&
      detail.length > 0 &&
      detail.length <= 300
      ? { fieldErrors: {}, nonFieldError: detail }
      : fallback;
  }

  const fieldErrors: Partial<Record<AccountSetupField, string>> = {};
  let nonFieldError: string | null = null;
  for (const [field, rawMessages] of entries) {
    const isAllowedField = ACCOUNT_SETUP_FIELDS.has(field as AccountSetupField);
    if (field !== "non_field_errors" && !isAllowedField) {
      return fallback;
    }

    const message = firstAccountSetupErrorMessage(rawMessages);
    if (!message) {
      return fallback;
    }

    if (field === "non_field_errors") {
      nonFieldError = message;
    } else {
      fieldErrors[field as AccountSetupField] = message;
    }
  }

  return entries.length > 0 ? { fieldErrors, nonFieldError } : fallback;
}

const ACCOUNT_SETUP_INVITATION_FIELDS = new Set<AccountSetupInvitationField>([
  "email",
]);

export function parseAccountSetupInvitationMutationErrors(
  value: unknown,
  fallbackMessage: string,
): MutationErrorResult<AccountSetupInvitationField> {
  const fallback = { fieldErrors: {}, nonFieldError: fallbackMessage };
  if (!isRecord(value)) {
    return fallback;
  }

  const entries = Object.entries(value);
  if (entries.length === 1 && entries[0][0] === "detail") {
    const detail = entries[0][1];
    return typeof detail === "string" &&
      detail.length > 0 &&
      detail.length <= 300
      ? { fieldErrors: {}, nonFieldError: detail }
      : fallback;
  }

  const fieldErrors: Partial<Record<AccountSetupInvitationField, string>> = {};
  let nonFieldError: string | null = null;
  for (const [field, rawMessages] of entries) {
    if (
      field !== "non_field_errors" &&
      !ACCOUNT_SETUP_INVITATION_FIELDS.has(
        field as AccountSetupInvitationField,
      )
    ) {
      return fallback;
    }
    const message = firstAccountSetupErrorMessage(rawMessages);
    if (!message) {
      return fallback;
    }
    if (field === "non_field_errors") {
      nonFieldError = message;
    } else {
      fieldErrors[field as AccountSetupInvitationField] = message;
    }
  }

  return entries.length > 0 ? { fieldErrors, nonFieldError } : fallback;
}
