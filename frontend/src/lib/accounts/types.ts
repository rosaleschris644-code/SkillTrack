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
  setup_available?: boolean;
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

  const { id, username, role, is_active, first_name, last_name, email, setup_available } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(username) ||
    !isManagedRole(role) ||
    typeof is_active !== "boolean" ||
    !isString(first_name) ||
    !isString(last_name) ||
    !isString(email) ||
    (setup_available !== undefined && typeof setup_available !== "boolean")
  ) {
    return null;
  }

  return { id, username, role, is_active, first_name, last_name, email, ...(setup_available === undefined ? {} : { setup_available }) };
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

export const BULK_IMPORT_KINDS = [
  "STUDENT_ROSTER",
  "TEACHER",
  "PARENT_GUARDIAN",
] as const;
export type BulkImportKind = (typeof BULK_IMPORT_KINDS)[number];

export type BulkImportInput =
  | {
      kind: "STUDENT_ROSTER";
      file: File;
      section_id: number;
      start_date: string;
      end_date?: string | null;
    }
  | {
      kind: "TEACHER";
      file: File;
    }
  | {
      kind: "PARENT_GUARDIAN";
      file: File;
      verify_relationships?: true;
    };

export type BulkImportRowField =
  | "username"
  | "first_name"
  | "last_name"
  | "email"
  | "student_username"
  | "section_id";

export type BulkImportRequestField =
  | "kind"
  | "file"
  | "section_id"
  | "start_date"
  | "end_date"
  | "verify_relationships"
  | "non_field_errors";

export type BulkImportRequestErrors = Partial<
  Record<BulkImportRequestField, string[]>
> & { detail?: string };

export interface BulkImportStudentContext {
  section: { id: number; name: string };
  academic_year: {
    id: number;
    name: string;
    starts_on: string;
    ends_on: string;
  };
  grade_level: { id: number; name: string };
  start_date: string;
  end_date: string | null;
}

export interface BulkImportPreviewRow {
  row_number: number;
  data: Record<"username" | "first_name" | "last_name" | "email", string> & { student_username?: string };
  errors: Partial<Record<BulkImportRowField, string[]>>;
  user_action: "CREATE" | "MATCH" | "REUSE_IN_FILE";
  matched_user: BulkImportUser | null;
  enrollment_action: "CREATE" | "EXISTS" | null;
  student: BulkImportUser | null;
  relationship_action: "CREATE_AND_VERIFY" | "VERIFY_EXISTING" | "ALREADY_VERIFIED" | null;
}

export interface BulkImportUser {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: ManagedRole;
}

export interface BulkImportPreview {
  kind: BulkImportKind;
  summary: {
    total_rows: number;
    valid_rows: number;
    invalid_rows: number;
    can_confirm: boolean;
  };
  context: BulkImportStudentContext | null;
  rows: BulkImportPreviewRow[];
  errors: Record<string, never>;
}

export interface BulkImportConfirmRow {
  row_number: number;
  user: BulkImportUser;
  user_action: "CREATED" | "MATCHED" | "REUSED";
  student_enrollment: {
    id: number;
    section_id: number;
    start_date: string;
    end_date: string | null;
  } | null;
  enrollment_action: "ENROLLED" | "EXISTING" | null;
  student: BulkImportUser | null;
  relationship: { id: number; is_verified: true } | null;
  relationship_action: "VERIFIED" | "ALREADY_VERIFIED" | null;
}

export interface BulkImportConfirmResult {
  kind: BulkImportKind;
  summary: {
    created_users: number;
    matched_users: number;
    created_enrollments: number;
    existing_enrollments: number;
    verified_relationships: number;
    already_verified_relationships: number;
  };
  context: BulkImportStudentContext | null;
  rows: BulkImportConfirmRow[];
}

export interface BulkImportConflict {
  detail: string;
  preview: BulkImportPreview;
}

export const BULK_IMPORT_CONFLICT_DETAIL =
  "The import can no longer be confirmed. Review the latest validation results.";

const BULK_IMPORT_ROW_FIELDS = new Set<BulkImportRowField>([
  "username",
  "first_name",
  "last_name",
  "email",
  "student_username",
  "section_id",
]);
const BULK_IMPORT_REQUEST_FIELDS = new Set<BulkImportRequestField>([
  "kind",
  "file",
  "section_id",
  "start_date",
  "end_date",
  "verify_relationships",
  "non_field_errors",
]);
const MAX_BULK_IMPORT_ROWS = 1000;
const MAX_BULK_IMPORT_ERROR_MESSAGES = 10;
const MAX_BULK_IMPORT_ERROR_LENGTH = 300;

function hasExactKeys(
  value: Record<string, unknown>,
  expectedKeys: readonly string[],
): boolean {
  const actualKeys = Object.keys(value);
  return (
    actualKeys.length === expectedKeys.length &&
    expectedKeys.every((key) => Object.hasOwn(value, key))
  );
}

function isBulkImportKind(value: unknown): value is BulkImportKind {
  return (
    typeof value === "string" &&
    BULK_IMPORT_KINDS.some((kind) => kind === value)
  );
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  if (Number(value.slice(0, 4)) < 1) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function isBoundedString(value: unknown, maximum = 1000): value is string {
  return typeof value === "string" && value.length <= maximum;
}

function parseBulkImportUser(value: unknown): BulkImportUser | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["id", "username", "first_name", "last_name", "email", "role"]) ||
    !isIntegerAtLeast(value.id, 1) ||
    !isBoundedString(value.username, 150) ||
    !isBoundedString(value.first_name, 150) ||
    !isBoundedString(value.last_name, 150) ||
    !isBoundedString(value.email, 254) ||
    !isManagedRole(value.role)
  ) return null;
  return {
    id: value.id, username: value.username, first_name: value.first_name,
    last_name: value.last_name, email: value.email, role: value.role,
  };
}

function parseSafeErrorMessages(value: unknown): string[] | null {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_BULK_IMPORT_ERROR_MESSAGES
  ) {
    return null;
  }
  if (
    value.some(
      (message) =>
        typeof message !== "string" ||
        message.length === 0 ||
        message.length > MAX_BULK_IMPORT_ERROR_LENGTH,
    )
  ) {
    return null;
  }
  return [...value];
}

function parseBulkImportStudentContext(
  value: unknown,
): BulkImportStudentContext | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      "section",
      "academic_year",
      "grade_level",
      "start_date",
      "end_date",
    ]) ||
    !isRecord(value.section) ||
    !hasExactKeys(value.section, ["id", "name"]) ||
    !isIntegerAtLeast(value.section.id, 1) ||
    !isBoundedString(value.section.name, 200) ||
    !isRecord(value.academic_year) ||
    !hasExactKeys(value.academic_year, [
      "id",
      "name",
      "starts_on",
      "ends_on",
    ]) ||
    !isIntegerAtLeast(value.academic_year.id, 1) ||
    !isBoundedString(value.academic_year.name, 200) ||
    !isDateOnly(value.academic_year.starts_on) ||
    !isDateOnly(value.academic_year.ends_on) ||
    !isRecord(value.grade_level) ||
    !hasExactKeys(value.grade_level, ["id", "name"]) ||
    !isIntegerAtLeast(value.grade_level.id, 1) ||
    !isBoundedString(value.grade_level.name, 200) ||
    !isDateOnly(value.start_date) ||
    !(value.end_date === null || isDateOnly(value.end_date))
  ) {
    return null;
  }
  if (
    value.academic_year.starts_on >= value.academic_year.ends_on ||
    value.start_date < value.academic_year.starts_on ||
    value.start_date > value.academic_year.ends_on ||
    (value.end_date !== null &&
      (value.end_date < value.start_date ||
        value.end_date > value.academic_year.ends_on))
  ) {
    return null;
  }

  return {
    section: { id: value.section.id, name: value.section.name },
    academic_year: {
      id: value.academic_year.id,
      name: value.academic_year.name,
      starts_on: value.academic_year.starts_on,
      ends_on: value.academic_year.ends_on,
    },
    grade_level: {
      id: value.grade_level.id,
      name: value.grade_level.name,
    },
    start_date: value.start_date,
    end_date: value.end_date,
  };
}

function parseBulkImportPreviewRow(
  value: unknown,
  kind: BulkImportKind,
): BulkImportPreviewRow | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["row_number", "data", "errors", "user_action", "matched_user", "enrollment_action", "student", "relationship_action"]) ||
    !isIntegerAtLeast(value.row_number, 2) ||
    !isRecord(value.data) ||
    !hasExactKeys(value.data, [
      "username",
      "first_name",
      "last_name",
      "email",
      ...(kind === "PARENT_GUARDIAN" ? ["student_username"] : []),
    ]) ||
    !isRecord(value.errors) ||
    !["CREATE", "MATCH", "REUSE_IN_FILE"].includes(value.user_action as string) ||
    (kind !== "PARENT_GUARDIAN" && value.user_action === "REUSE_IN_FILE")
  ) {
    return null;
  }

  const { username, first_name, last_name, email, student_username } = value.data;
  if (
    !isBoundedString(username, 150) ||
    !isBoundedString(first_name, 150) ||
    !isBoundedString(last_name, 150) ||
    !isBoundedString(email, 254) ||
    (kind === "PARENT_GUARDIAN" && !isBoundedString(student_username, 150))
  ) {
    return null;
  }

  const matchedUser = value.matched_user === null ? null : parseBulkImportUser(value.matched_user);
  const student = value.student === null ? null : parseBulkImportUser(value.student);
  const enrollmentAction = value.enrollment_action;
  const relationshipAction = value.relationship_action;
  if (
    (value.matched_user !== null && !matchedUser) ||
    (value.student !== null && !student) ||
    (value.user_action === "MATCH" && matchedUser?.role !== (kind === "STUDENT_ROSTER" ? "STUDENT" : kind === "TEACHER" ? "TEACHER" : "PARENT")) ||
    (value.user_action !== "MATCH" && matchedUser !== null) ||
    (kind !== "STUDENT_ROSTER" && enrollmentAction !== null) ||
    (kind === "STUDENT_ROSTER" && !["CREATE", "EXISTS"].includes(enrollmentAction as string)) ||
    (kind !== "PARENT_GUARDIAN" && (student !== null || relationshipAction !== null)) ||
    (kind === "PARENT_GUARDIAN" && student !== null && student.role !== "STUDENT") ||
    (relationshipAction !== null && !["CREATE_AND_VERIFY", "VERIFY_EXISTING", "ALREADY_VERIFIED"].includes(relationshipAction as string))
  ) return null;

  const errors: Partial<Record<BulkImportRowField, string[]>> = {};
  for (const [field, rawMessages] of Object.entries(value.errors)) {
    if (!BULK_IMPORT_ROW_FIELDS.has(field as BulkImportRowField)) {
      return null;
    }
    if (field === "student_username" && kind !== "PARENT_GUARDIAN") return null;
    if (field === "section_id" && kind !== "STUDENT_ROSTER") return null;
    const messages = parseSafeErrorMessages(rawMessages);
    if (!messages) {
      return null;
    }
    errors[field as BulkImportRowField] = messages;
  }
  if (kind === "PARENT_GUARDIAN" && Object.keys(errors).length === 0 && (student === null || relationshipAction === null)) return null;

  return {
    row_number: value.row_number,
    data: {
      username, first_name, last_name, email,
      ...(kind === "PARENT_GUARDIAN" ? { student_username: student_username as string } : {}),
    },
    errors,
    user_action: value.user_action as BulkImportPreviewRow["user_action"],
    matched_user: matchedUser,
    enrollment_action: enrollmentAction as BulkImportPreviewRow["enrollment_action"],
    student,
    relationship_action: relationshipAction as BulkImportPreviewRow["relationship_action"],
  };
}

export function parseBulkImportPreview(
  value: unknown,
): BulkImportPreview | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["kind", "summary", "context", "rows", "errors"]) ||
    !isBulkImportKind(value.kind) ||
    !isRecord(value.summary) ||
    !hasExactKeys(value.summary, [
      "total_rows",
      "valid_rows",
      "invalid_rows",
      "can_confirm",
    ]) ||
    !isIntegerAtLeast(value.summary.total_rows, 0) ||
    !isIntegerAtLeast(value.summary.valid_rows, 0) ||
    !isIntegerAtLeast(value.summary.invalid_rows, 0) ||
    typeof value.summary.can_confirm !== "boolean" ||
    !Array.isArray(value.rows) ||
    value.rows.length > MAX_BULK_IMPORT_ROWS ||
    !isRecord(value.errors) ||
    Object.keys(value.errors).length !== 0
  ) {
    return null;
  }

  const context =
    value.context === null
      ? null
      : parseBulkImportStudentContext(value.context);
  if (
    (value.kind === "STUDENT_ROSTER" && context === null) ||
    (value.kind !== "STUDENT_ROSTER" && value.context !== null)
  ) {
    return null;
  }

  const rows: BulkImportPreviewRow[] = [];
  const rowNumbers = new Set<number>();
  for (const rawRow of value.rows) {
    const row = parseBulkImportPreviewRow(rawRow, value.kind);
    if (!row || rowNumbers.has(row.row_number)) {
      return null;
    }
    rowNumbers.add(row.row_number);
    rows.push(row);
  }

  const actualInvalidRows = rows.filter(
    (row) => Object.keys(row.errors).length > 0,
  ).length;
  const canConfirm = rows.length > 0 && actualInvalidRows === 0;
  if (
    value.summary.total_rows !== rows.length ||
    value.summary.valid_rows + value.summary.invalid_rows !==
      value.summary.total_rows ||
    value.summary.invalid_rows !== actualInvalidRows ||
    value.summary.can_confirm !== canConfirm
  ) {
    return null;
  }

  return {
    kind: value.kind,
    summary: {
      total_rows: value.summary.total_rows,
      valid_rows: value.summary.valid_rows,
      invalid_rows: value.summary.invalid_rows,
      can_confirm: value.summary.can_confirm,
    },
    context,
    rows,
    errors: {},
  };
}

function parseBulkImportConfirmRow(
  value: unknown,
  kind: BulkImportKind,
): BulkImportConfirmRow | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["row_number", "user", "user_action", "student_enrollment", "enrollment_action", "student", "relationship", "relationship_action"]) ||
    !isIntegerAtLeast(value.row_number, 2) ||
    !["CREATED", "MATCHED", "REUSED"].includes(value.user_action as string)
  ) {
    return null;
  }

  const user = parseBulkImportUser(value.user);
  const student = value.student === null ? null : parseBulkImportUser(value.student);
  if (!user || (value.student !== null && !student)) return null;

  const expectedRole: ManagedRole =
    kind === "STUDENT_ROSTER"
      ? "STUDENT"
      : kind === "TEACHER"
        ? "TEACHER"
        : "PARENT";
  if (user.role !== expectedRole || (kind !== "PARENT_GUARDIAN" && value.user_action === "REUSED")) {
    return null;
  }

  let studentEnrollment: BulkImportConfirmRow["student_enrollment"] = null;
  if (value.student_enrollment !== null) {
    if (
      !isRecord(value.student_enrollment) ||
      !hasExactKeys(value.student_enrollment, [
        "id",
        "section_id",
        "start_date",
        "end_date",
      ]) ||
      !isIntegerAtLeast(value.student_enrollment.id, 1) ||
      !isIntegerAtLeast(value.student_enrollment.section_id, 1) ||
      !isDateOnly(value.student_enrollment.start_date) ||
      !(
        value.student_enrollment.end_date === null ||
        isDateOnly(value.student_enrollment.end_date)
      )
    ) {
      return null;
    }
    studentEnrollment = {
      id: value.student_enrollment.id,
      section_id: value.student_enrollment.section_id,
      start_date: value.student_enrollment.start_date,
      end_date: value.student_enrollment.end_date,
    };
  }
  const enrollmentAction = value.enrollment_action;
  const relationshipAction = value.relationship_action;
  const relationship = value.relationship;
  if (
    (kind === "STUDENT_ROSTER" && studentEnrollment === null) ||
    (kind !== "STUDENT_ROSTER" && (studentEnrollment !== null || enrollmentAction !== null)) ||
    (kind === "STUDENT_ROSTER" && !["ENROLLED", "EXISTING"].includes(enrollmentAction as string)) ||
    (kind !== "PARENT_GUARDIAN" && (student !== null || relationship !== null || relationshipAction !== null)) ||
    (kind === "PARENT_GUARDIAN" && (student?.role !== "STUDENT" || !isRecord(relationship) || !hasExactKeys(relationship, ["id", "is_verified"]) || !isIntegerAtLeast(relationship.id, 1) || relationship.is_verified !== true || !["VERIFIED", "ALREADY_VERIFIED"].includes(relationshipAction as string)))
  ) {
    return null;
  }

  return {
    row_number: value.row_number,
    user,
    user_action: value.user_action as BulkImportConfirmRow["user_action"],
    student_enrollment: studentEnrollment,
    enrollment_action: enrollmentAction as BulkImportConfirmRow["enrollment_action"],
    student,
    relationship: relationship as BulkImportConfirmRow["relationship"],
    relationship_action: relationshipAction as BulkImportConfirmRow["relationship_action"],
  };
}

export function parseBulkImportConfirmResult(
  value: unknown,
): BulkImportConfirmResult | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["kind", "summary", "context", "rows"]) ||
    !isBulkImportKind(value.kind) ||
    !isRecord(value.summary) ||
    !hasExactKeys(value.summary, ["created_users", "matched_users", "created_enrollments", "existing_enrollments", "verified_relationships", "already_verified_relationships"]) ||
    !isIntegerAtLeast(value.summary.created_users, 0) ||
    !isIntegerAtLeast(value.summary.created_enrollments, 0) ||
    !isIntegerAtLeast(value.summary.matched_users, 0) ||
    !isIntegerAtLeast(value.summary.existing_enrollments, 0) ||
    !isIntegerAtLeast(value.summary.verified_relationships, 0) ||
    !isIntegerAtLeast(value.summary.already_verified_relationships, 0) ||
    !Array.isArray(value.rows) ||
    value.rows.length > MAX_BULK_IMPORT_ROWS
  ) {
    return null;
  }

  const context =
    value.context === null
      ? null
      : parseBulkImportStudentContext(value.context);
  if (
    (value.kind === "STUDENT_ROSTER" && context === null) ||
    (value.kind !== "STUDENT_ROSTER" && value.context !== null)
  ) {
    return null;
  }

  const rows: BulkImportConfirmRow[] = [];
  const rowNumbers = new Set<number>();
  for (const rawRow of value.rows) {
    const row = parseBulkImportConfirmRow(rawRow, value.kind);
    if (!row || rowNumbers.has(row.row_number)) {
      return null;
    }
    rowNumbers.add(row.row_number);
    rows.push(row);
  }
  if (
    rows.length === 0 ||
    value.summary.created_users !== rows.filter((row) => row.user_action === "CREATED").length ||
    value.summary.matched_users !== new Set(rows.filter((row) => row.user_action === "MATCHED").map((row) => row.user.id)).size ||
    value.summary.created_enrollments !== rows.filter((row) => row.enrollment_action === "ENROLLED").length ||
    value.summary.existing_enrollments !== rows.filter((row) => row.enrollment_action === "EXISTING").length ||
    value.summary.verified_relationships !== rows.filter((row) => row.relationship_action === "VERIFIED").length ||
    value.summary.already_verified_relationships !== rows.filter((row) => row.relationship_action === "ALREADY_VERIFIED").length ||
    (value.kind === "STUDENT_ROSTER" &&
      rows.some((row) => {
        const enrollment = row.student_enrollment;
        return (
          enrollment === null ||
          enrollment.section_id !== context?.section.id ||
          enrollment.start_date !== context?.start_date ||
          enrollment.end_date !== context?.end_date
        );
      }))
  ) {
    return null;
  }

  return {
    kind: value.kind,
    summary: {
      created_users: value.summary.created_users,
      matched_users: value.summary.matched_users,
      created_enrollments: value.summary.created_enrollments,
      existing_enrollments: value.summary.existing_enrollments,
      verified_relationships: value.summary.verified_relationships,
      already_verified_relationships: value.summary.already_verified_relationships,
    },
    context,
    rows,
  };
}

export function parseBulkImportConflict(
  value: unknown,
): BulkImportConflict | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["detail", "preview"]) ||
    value.detail !== BULK_IMPORT_CONFLICT_DETAIL
  ) {
    return null;
  }
  const preview = parseBulkImportPreview(value.preview);
  return preview ? { detail: value.detail, preview } : null;
}

export function parseBulkImportRequestErrors(
  value: unknown,
): BulkImportRequestErrors | null {
  if (!isRecord(value)) {
    return null;
  }
  const entries = Object.entries(value);
  if (entries.length === 0 || entries.length > 7) {
    return null;
  }

  const errors: BulkImportRequestErrors = {};
  for (const [field, rawValue] of entries) {
    if (field === "detail") {
      if (
        typeof rawValue !== "string" ||
        rawValue.length === 0 ||
        rawValue.length > MAX_BULK_IMPORT_ERROR_LENGTH
      ) {
        return null;
      }
      errors.detail = rawValue;
      continue;
    }
    if (!BULK_IMPORT_REQUEST_FIELDS.has(field as BulkImportRequestField)) {
      return null;
    }
    const messages = parseSafeErrorMessages(rawValue);
    if (!messages) {
      return null;
    }
    errors[field as BulkImportRequestField] = messages;
  }
  return errors;
}
