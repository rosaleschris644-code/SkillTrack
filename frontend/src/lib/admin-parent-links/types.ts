export type SuccessParser<T> = (value: unknown) => T | null;

export interface AdminParentLearnerIdentity {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  is_active: boolean;
}

export interface AdminParentLearnerLink {
  id: number;
  parent: AdminParentLearnerIdentity;
  student: AdminParentLearnerIdentity;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminParentLearnerLinkCreateInput {
  parent_id: number;
  student_id: number;
}

export interface AdminParentLearnerLinkVerificationInput {
  is_verified: boolean;
}

export type AdminParentLearnerLinkErrorField =
  | "parent_id"
  | "student_id"
  | "is_verified"
  | "non_field_errors";

export type AdminParentLearnerLinkValidationErrors = Partial<
  Record<AdminParentLearnerLinkErrorField, string[]>
>;

export interface AdminParentLearnerLinkFilterErrors {
  verified: string[];
}

export interface AdminParentLearnerLinkDuplicate {
  code: "parent_student_link.already_exists";
  detail: "This parent and learner are already linked.";
}

const IDENTITY_KEYS = [
  "id", "username", "first_name", "last_name", "email", "is_active",
] as const;
const LINK_KEYS = [
  "id", "parent", "student", "is_verified", "created_at", "updated_at",
] as const;
const MUTATION_ERROR_FIELDS = new Set<AdminParentLearnerLinkErrorField>([
  "parent_id", "student_id", "is_verified", "non_field_errors",
]);
const MAX_LINKS = 10000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return (
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function isPositiveId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isBoundedString(value: unknown, maximum: number, allowEmpty = false): value is string {
  return (
    typeof value === "string" &&
    value.length <= maximum &&
    (allowEmpty || value.trim().length > 0)
  );
}

function isIsoDateTime(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return (
    year >= 1 && month >= 1 && month <= 12 &&
    day >= 1 && day <= days[month - 1] &&
    Number(hourText) <= 23 && Number(minuteText) <= 59 && Number(secondText) <= 59 &&
    (offsetHourText === undefined ||
      (Number(offsetHourText) <= 23 && Number(offsetMinuteText) <= 59)) &&
    Number.isFinite(Date.parse(value))
  );
}

export function parseAdminParentLearnerIdentity(value: unknown): AdminParentLearnerIdentity | null {
  if (!isRecord(value) || !hasExactKeys(value, IDENTITY_KEYS)) return null;
  if (
    !isPositiveId(value.id) ||
    !isBoundedString(value.username, 150) ||
    !isBoundedString(value.first_name, 150, true) ||
    !isBoundedString(value.last_name, 150, true) ||
    !isBoundedString(value.email, 254, true) ||
    typeof value.is_active !== "boolean"
  ) return null;
  return {
    id: value.id,
    username: value.username,
    first_name: value.first_name,
    last_name: value.last_name,
    email: value.email,
    is_active: value.is_active,
  };
}

export function parseAdminParentLearnerLink(value: unknown): AdminParentLearnerLink | null {
  if (!isRecord(value) || !hasExactKeys(value, LINK_KEYS)) return null;
  const parent = parseAdminParentLearnerIdentity(value.parent);
  const student = parseAdminParentLearnerIdentity(value.student);
  if (
    !isPositiveId(value.id) || !parent || !student ||
    typeof value.is_verified !== "boolean" ||
    !isIsoDateTime(value.created_at) || !isIsoDateTime(value.updated_at)
  ) return null;
  return {
    id: value.id,
    parent,
    student,
    is_verified: value.is_verified,
    created_at: value.created_at,
    updated_at: value.updated_at,
  };
}

export function parseAdminParentLearnerLinkList(value: unknown): AdminParentLearnerLink[] | null {
  if (!Array.isArray(value) || value.length > MAX_LINKS) return null;
  const links: AdminParentLearnerLink[] = [];
  for (const item of value) {
    const link = parseAdminParentLearnerLink(item);
    if (!link) return null;
    links.push(link);
  }
  return links;
}

export function parseAdminParentLearnerLinkDuplicate(value: unknown): AdminParentLearnerLinkDuplicate | null {
  if (
    !isRecord(value) || !hasExactKeys(value, ["code", "detail"]) ||
    value.code !== "parent_student_link.already_exists" ||
    value.detail !== "This parent and learner are already linked."
  ) return null;
  return {
    code: "parent_student_link.already_exists",
    detail: "This parent and learner are already linked.",
  };
}

export function parseAdminParentLearnerLinkValidationErrors(
  value: unknown,
): AdminParentLearnerLinkValidationErrors | null {
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  if (entries.length === 0 || entries.length > MUTATION_ERROR_FIELDS.size) return null;
  const result: AdminParentLearnerLinkValidationErrors = {};
  for (const [key, messages] of entries) {
    if (!MUTATION_ERROR_FIELDS.has(key as AdminParentLearnerLinkErrorField)) return null;
    if (!isBoundedErrorMessages(messages)) return null;
    result[key as keyof AdminParentLearnerLinkValidationErrors] = messages;
  }
  return result;
}

function isBoundedErrorMessages(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 10 &&
    value.every((message) => isBoundedString(message, 500));
}

export function parseAdminParentLearnerLinkFilterErrors(
  value: unknown,
): AdminParentLearnerLinkFilterErrors | null {
  if (!isRecord(value) || !hasExactKeys(value, ["verified"])) return null;
  if (!isBoundedErrorMessages(value.verified)) return null;
  return { verified: value.verified };
}
