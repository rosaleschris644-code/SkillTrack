export const ACTION_TARGETS = {
  USER_ACTIVATED: ["USER"], USER_DEACTIVATED: ["USER"],
  ENROLLMENT_CREATED: ["STUDENT_ENROLLMENT"], ENROLLMENT_TRANSFERRED: ["STUDENT_ENROLLMENT"],
  TEACHER_ASSIGNMENT_CHANGED: ["TEACHER_CLASS_ASSIGNMENT"], PARENT_LINK_VERIFIED: ["PARENT_STUDENT_LINK"],
  ASSESSMENT_PUBLISHED: ["ASSESSMENT"], REPORT_APPROVED: ["PARENT_REPORT_REQUEST"],
  REPORT_REJECTED: ["PARENT_REPORT_REQUEST"], RECOMMENDATION_APPROVED: ["RESULT_RECOMMENDATION"],
  CURRICULUM_CHANGED: ["CURRICULUM_FRAMEWORK", "CURRICULUM_SUBJECT", "SKILL", "SUBJECT", "GRADE_LEVEL"],
} as const;
export type AuditAction = keyof typeof ACTION_TARGETS;
export const AUDIT_ACTIONS = Object.keys(ACTION_TARGETS) as AuditAction[];
export const AUDIT_TARGETS = [...new Set(Object.values(ACTION_TARGETS).flat())];
export type AuditTarget = typeof AUDIT_TARGETS[number];
export const AUDIT_RESULTS = ["SUCCESS", "FAILURE"] as const;
export interface AuditRecord {
  id: number; event_id: string; actor_id: number; actor_role: "ADMIN" | "TEACHER" | "STUDENT" | "PARENT";
  action: AuditAction; target_type: AuditTarget; target_id: number; recorded_at: string;
  result: "SUCCESS" | "FAILURE"; context: { channel?: "ADMIN_UI" | "TEACHER_UI" | "INTERNAL";
    reason_code?: "VALIDATION_REJECTED" | "STATE_CONFLICT" | "ACCESS_DENIED" | "DEPENDENCY_UNAVAILABLE" };
}
export interface AuditPage { results: AuditRecord[]; next_cursor: string | null }
export type AuditFilters = { action?: string; result?: string; target_type?: string; actor_id?: string; target_id?: string };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return record(value) && Object.keys(value).length === keys.length
    && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}
const positive = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
export function validCursor(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 2048 && /^[A-Za-z0-9_.:-]+$/.test(value);
}
function timestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) return false;
  const [, y, m, d, h, min, s, oh, om] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
    && Number(h) < 24 && Number(min) < 60 && Number(s) < 60
    && (oh === undefined || Number(oh) < 24 && Number(om) < 60) && Number.isFinite(Date.parse(value));
}
export function parseAuditRecord(value: unknown): AuditRecord | null {
  if (!exact(value, ["id", "event_id", "actor_id", "actor_role", "action", "target_type", "target_id", "recorded_at", "result", "context"])
    || !positive(value.id) || !positive(value.actor_id) || !positive(value.target_id)
    || typeof value.event_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value.event_id)
    || !["ADMIN", "TEACHER", "STUDENT", "PARENT"].includes(value.actor_role as string)
    || !AUDIT_ACTIONS.includes(value.action as AuditAction)
    || !(ACTION_TARGETS[value.action as AuditAction] as readonly unknown[]).includes(value.target_type)
    || !AUDIT_RESULTS.includes(value.result as "SUCCESS") || !timestamp(value.recorded_at) || !record(value.context)) return null;
  const context = value.context;
  if (Object.keys(context).some((key) => !["channel", "reason_code"].includes(key))
    || (Object.hasOwn(context, "channel") && !["ADMIN_UI", "TEACHER_UI", "INTERNAL"].includes(context.channel as string))
    || (Object.hasOwn(context, "reason_code") && (value.result !== "FAILURE"
      || !["VALIDATION_REJECTED", "STATE_CONFLICT", "ACCESS_DENIED", "DEPENDENCY_UNAVAILABLE"].includes(context.reason_code as string)))) return null;
  // Construct only whitelisted own properties, never preserve a supplied prototype.
  return { id: value.id, event_id: value.event_id, actor_id: value.actor_id, actor_role: value.actor_role as AuditRecord["actor_role"],
    action: value.action as AuditAction, target_type: value.target_type as AuditTarget, target_id: value.target_id,
    recorded_at: value.recorded_at, result: value.result as AuditRecord["result"],
    context: { ...(Object.hasOwn(context, "channel") ? { channel: context.channel as AuditRecord["context"]["channel"] } : {}),
      ...(Object.hasOwn(context, "reason_code") ? { reason_code: context.reason_code as AuditRecord["context"]["reason_code"] } : {}) } };
}
export function validAuditQuery(params: URLSearchParams): boolean {
  const allowed = ["action", "result", "target_type", "actor_id", "target_id", "page_size", "cursor"];
  for (const [key, value] of params) {
    if (!allowed.includes(key) || params.getAll(key).length !== 1) return false;
    if (key === "action" && !AUDIT_ACTIONS.includes(value as AuditAction)) return false;
    if (key === "result" && !(AUDIT_RESULTS as readonly string[]).includes(value)) return false;
    if (key === "target_type" && !(AUDIT_TARGETS as readonly string[]).includes(value)) return false;
    if (["actor_id", "target_id", "page_size"].includes(key)
      && (!/^\d{1,16}$/.test(value) || !positive(Number(value)) || (key === "page_size" && Number(value) > 50))) return false;
    if (key === "cursor" && !validCursor(value)) return false;
  }
  return true;
}
export function parseAuditPage(value: unknown, params = new URLSearchParams()): AuditPage | null {
  if (!validAuditQuery(params) || !exact(value, ["results", "next_cursor"]) || !Array.isArray(value.results)
    || value.results.length > Number(params.get("page_size") ?? 25)
    || (value.next_cursor !== null && (!validCursor(value.next_cursor)
      || value.next_cursor === params.get("cursor") || value.results.length !== Number(params.get("page_size") ?? 25)))) return null;
  const rows = value.results.map(parseAuditRecord);
  if (rows.some((row) => row === null)) return null;
  const results = rows as AuditRecord[];
  if (new Set(results.map((row) => row.id)).size !== results.length || new Set(results.map((row) => row.event_id)).size !== results.length) return null;
  if (results.some((row) => ["action", "result", "target_type", "actor_id", "target_id"].some((key) =>
    params.has(key) && String(row[key as keyof AuditRecord]) !== (key.endsWith("_id") ? String(Number(params.get(key))) : params.get(key))))) return null;
  return { results, next_cursor: value.next_cursor as string | null };
}
