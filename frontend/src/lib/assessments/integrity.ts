/** Area 20A wire contracts only: contextual signals, never grading evidence. */
export const INTEGRITY_ERRORS = {
  "integrity.invalid_request": [400, "The integrity signal request is invalid."],
  "integrity.payload_too_large": [413, "The integrity signal request is too large."],
  "integrity.policy_locked": [409, "Integrity tracking can only be changed on a draft assessment."],
  "integrity.tracking_disabled": [409, "Integrity tracking is disabled."],
  "integrity.attempt_unavailable": [409, "The assessment attempt is unavailable."],
  "integrity.attempt_mismatch": [409, "The assessment attempt has changed."],
  "integrity.attempt_terminal": [409, "This attempt no longer accepts integrity signals."],
  "integrity.limit_reached": [409, "The stored signal limit has been reached. No new signal was recorded."],
  "integrity.unavailable": [503, "Integrity signals are temporarily unavailable."],
  "assessment.not_published": [409, "This assessment is not open for integrity recording."],
  "submission.already_submitted": [409, "This assessment attempt has already been submitted."],
  "assignment.not_open": [403, "This assignment is not available yet."],
  "assignment.deadline_passed": [403, "The assignment deadline has passed."],
  "assignment.not_started": [403, "The timed assessment has not been started."],
  "assignment.expired": [403, "The timed assessment has expired."],
} as const;

export type IntegrityErrorCode = keyof typeof INTEGRITY_ERRORS;
export type IntegrityApiError = { code: IntegrityErrorCode; detail: string };
export type IntegrityTeacherPolicy = { tracking_enabled: boolean };
export type IntegritySignalInput = { attempt_id: number; event_id: string; event_type: "PAGE_HIDDEN" };
const POLICY_REASONS = [
  "integrity.tracking_disabled", "assessment.not_published", "integrity.attempt_unavailable",
  "submission.already_submitted", "integrity.attempt_terminal", "assignment.not_open",
  "assignment.deadline_passed", "assignment.not_started", "assignment.expired", "integrity.limit_reached",
] as const;
type IntegrityPolicyReason = (typeof POLICY_REASONS)[number];
export type IntegrityStudentPolicy = IntegrityTeacherPolicy & {
  attempt_id: number | null;
  event_type: "PAGE_HIDDEN" | null;
  max_events: 200 | null;
  recorded_count: number;
  limit_reached: boolean;
  recording_allowed: boolean;
  unavailable_reason: IntegrityPolicyReason | null;
};
export type IntegritySignalReceipt = {
  created: boolean;
  event_id: string;
  event_type: "PAGE_HIDDEN";
  recorded_at: string;
  recorded_count: number;
  max_events: 200;
  limit_reached: boolean;
};
export type IntegrityTeacherSummary = IntegrityTeacherPolicy & {
  recorded_count: number;
  limit_reached: boolean;
  max_events: 200 | null;
  events: { recorded_at: string }[];
};

function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
  return Reflect.ownKeys(value).length === keys.length
    && keys.every((key) => Object.prototype.propertyIsEnumerable.call(value, key));
}

export function isIntegrityId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function uuid(value: unknown): value is string {
  // Match Python UUID canonical syntax; do not invent a version restriction.
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function recordedTime(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) return false;
  const [, y, m, d, h, min, sec, oh, om] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
    && Number(h) <= 23 && Number(min) <= 59 && Number(sec) <= 59
    && (oh === undefined || (Number(oh) <= 23 && Number(om) <= 59))
    && Number.isFinite(Date.parse(value));
}

function capped(count: unknown, limit: unknown): count is number {
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 && count <= 200
    && limit === (count === 200);
}

function errorCode(value: unknown): value is IntegrityErrorCode {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(INTEGRITY_ERRORS, value);
}

export function parseIntegrityApiError(value: unknown, status: number): IntegrityApiError | null {
  if (!exact(value, ["code", "detail"]) || !errorCode(value.code)) return null;
  const [expectedStatus, detail] = INTEGRITY_ERRORS[value.code];
  return status === expectedStatus && value.detail === detail ? { code: value.code, detail } : null;
}

export function parseIntegrityTeacherPolicy(value: unknown): IntegrityTeacherPolicy | null {
  return exact(value, ["tracking_enabled"]) && typeof value.tracking_enabled === "boolean"
    ? { tracking_enabled: value.tracking_enabled } : null;
}

export function parseIntegritySignalInput(value: unknown): IntegritySignalInput | null {
  return exact(value, ["attempt_id", "event_id", "event_type"]) && isIntegrityId(value.attempt_id)
    && uuid(value.event_id) && value.event_type === "PAGE_HIDDEN"
    ? { attempt_id: value.attempt_id, event_id: value.event_id, event_type: "PAGE_HIDDEN" } : null;
}

export function parseIntegrityStudentPolicy(value: unknown): IntegrityStudentPolicy | null {
  if (!exact(value, ["tracking_enabled", "attempt_id", "event_type", "max_events", "recorded_count",
    "limit_reached", "recording_allowed", "unavailable_reason"])
    || typeof value.tracking_enabled !== "boolean" || typeof value.recording_allowed !== "boolean"
    || (value.attempt_id !== null && !isIntegrityId(value.attempt_id))
    || !capped(value.recorded_count, value.limit_reached)
    || (value.unavailable_reason !== null && !POLICY_REASONS.some((reason) => reason === value.unavailable_reason))) return null;
  if (value.tracking_enabled) {
    if (value.event_type !== "PAGE_HIDDEN" || value.max_events !== 200 || value.unavailable_reason === "integrity.tracking_disabled") return null;
  } else if (value.event_type !== null || value.max_events !== null || value.recorded_count !== 0
    || value.unavailable_reason !== "integrity.tracking_disabled") return null;
  if (value.recording_allowed !== (value.unavailable_reason === null)
    || (value.recording_allowed && (!value.tracking_enabled || value.attempt_id === null || value.limit_reached))
    || (value.unavailable_reason === "integrity.attempt_unavailable" && value.attempt_id !== null)
    || (value.unavailable_reason === "integrity.limit_reached" && !value.limit_reached)
    || (value.attempt_id === null && (value.recorded_count !== 0
      || !["integrity.tracking_disabled", "assessment.not_published", "integrity.attempt_unavailable"].includes(String(value.unavailable_reason))))) return null;
  return {
    tracking_enabled: value.tracking_enabled, attempt_id: value.attempt_id,
    event_type: value.event_type as "PAGE_HIDDEN" | null, max_events: value.max_events as 200 | null,
    recorded_count: value.recorded_count, limit_reached: value.limit_reached as boolean,
    recording_allowed: value.recording_allowed, unavailable_reason: value.unavailable_reason as IntegrityPolicyReason | null,
  };
}

export function parseIntegritySignalReceipt(value: unknown, expectedEventId?: string): IntegritySignalReceipt | null {
  if (!exact(value, ["created", "event_id", "event_type", "recorded_at", "recorded_count", "max_events", "limit_reached"])
    || typeof value.created !== "boolean" || !uuid(value.event_id) || value.event_type !== "PAGE_HIDDEN"
    || !recordedTime(value.recorded_at) || !capped(value.recorded_count, value.limit_reached)
    || value.recorded_count < 1 || value.max_events !== 200
    || (expectedEventId !== undefined && (!uuid(expectedEventId) || value.event_id.toLowerCase() !== expectedEventId.toLowerCase()))) return null;
  return { created: value.created, event_id: value.event_id, event_type: "PAGE_HIDDEN", recorded_at: value.recorded_at,
    recorded_count: value.recorded_count, max_events: 200, limit_reached: value.limit_reached as boolean };
}

export function parseIntegrityTeacherSummary(value: unknown): IntegrityTeacherSummary | null {
  if (!exact(value, ["tracking_enabled", "recorded_count", "limit_reached", "max_events", "events"])
    || typeof value.tracking_enabled !== "boolean" || !capped(value.recorded_count, value.limit_reached)
    || !Array.isArray(value.events) || value.events.length !== value.recorded_count
    || value.max_events !== (value.tracking_enabled ? 200 : null)
    || (!value.tracking_enabled && value.recorded_count !== 0)) return null;
  const events: { recorded_at: string }[] = [];
  for (const event of value.events) {
    if (!exact(event, ["recorded_at"]) || !recordedTime(event.recorded_at)) return null;
    events.push({ recorded_at: event.recorded_at });
  }
  // Preserve backend order and microsecond precision; never sort or fabricate.
  return { tracking_enabled: value.tracking_enabled, recorded_count: value.recorded_count,
    limit_reached: value.limit_reached as boolean, max_events: value.max_events as 200 | null, events };
}
