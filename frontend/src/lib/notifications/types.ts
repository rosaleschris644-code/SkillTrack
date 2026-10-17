export const NOTIFICATION_KINDS = [
  "TEACHER_PARENT_REQUEST", "TEACHER_REVIEW", "TEACHER_DEADLINE", "STUDENT_ASSIGNED",
  "STUDENT_DUE", "STUDENT_RESULT", "PARENT_APPROVED", "PARENT_REJECTED",
  "ADMIN_IMPORT_FAILED", "ADMIN_SETUP_FAILED", "ADMIN_ACCOUNT_FAILED",
] as const;
export type NotificationKind = typeof NOTIFICATION_KINDS[number];
export interface NotificationItem {
  id: number;
  kind: NotificationKind;
  occurred_at: string;
  title: string;
  detail: string;
  href: string;
  read_at: string | null;
}
export interface NotificationPage { results: NotificationItem[]; next_cursor: string | null }

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length
    && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function timestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!parts) return false;
  const [, y, m, d, h, min, s, oh, om] = parts;
  const year = Number(y), month = Number(m), day = Number(d);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
    && Number(h) < 24 && Number(min) < 60 && Number(s) < 60
    && (oh === undefined || Number(oh) < 24 && Number(om) < 60) && Number.isFinite(Date.parse(value));
}

function safeText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max
    && !/[\u0000-\u001f\u007f]/.test(value);
}

function destination(kind: NotificationKind, href: unknown): href is string {
  if (typeof href !== "string" || href.length > 200) return false;
  const id = "[1-9]\\d*";
  const patterns: Record<NotificationKind, string> = {
    TEACHER_PARENT_REQUEST: `/workspace/parent-requests/${id}`,
    TEACHER_REVIEW: `/workspace/assessments/assign/${id}/results`,
    TEACHER_DEADLINE: `/workspace/assessments/assign/${id}`,
    STUDENT_ASSIGNED: "/workspace/assigned", STUDENT_DUE: "/workspace/assigned", STUDENT_RESULT: "/workspace/assigned",
    PARENT_APPROVED: `/workspace/reports/${id}`, PARENT_REJECTED: `/workspace/reports/${id}`,
    ADMIN_IMPORT_FAILED: "/workspace/users/import", ADMIN_SETUP_FAILED: "/workspace/school-setup", ADMIN_ACCOUNT_FAILED: "/workspace/users",
  };
  if (!new RegExp(`^${patterns[kind]}$`).test(href)) return false;
  const lastId = href.match(/\/(\d+)(?:\/results)?$/)?.[1];
  return !lastId || Number.isSafeInteger(Number(lastId));
}

export function parseNotificationItem(value: unknown): NotificationItem | null {
  if (!exact(value, ["id", "kind", "occurred_at", "title", "detail", "href", "read_at"])
    || typeof value.id !== "number" || !Number.isSafeInteger(value.id) || value.id < 1
    || typeof value.kind !== "string" || !NOTIFICATION_KINDS.includes(value.kind as NotificationKind)
    || !timestamp(value.occurred_at) || !safeText(value.title, 120) || !safeText(value.detail, 500)
    || !destination(value.kind as NotificationKind, value.href)
    || (value.read_at !== null && !timestamp(value.read_at))) return null;
  return { id: value.id, kind: value.kind as NotificationKind, occurred_at: value.occurred_at,
    title: value.title, detail: value.detail, href: value.href, read_at: value.read_at as string | null };
}

export function parseNotificationRead(value: unknown): NotificationItem | null {
  const item = parseNotificationItem(value);
  return item?.read_at ? item : null;
}

export function validNotificationCursor(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 1024 && /^[A-Za-z0-9_:\-]+$/.test(value);
}

export function parseNotificationPage(value: unknown): NotificationPage | null {
  if (!exact(value, ["results", "next_cursor"]) || !Array.isArray(value.results) || value.results.length > 50
    || (value.next_cursor !== null && !validNotificationCursor(value.next_cursor))) return null;
  const results: NotificationItem[] = [];
  for (const raw of value.results) {
    const item = parseNotificationItem(raw);
    if (!item || results.some((other) => other.id === item.id)) return null;
    results.push(item);
  }
  if (value.next_cursor !== null && results.length === 0) return null;
  return { results, next_cursor: value.next_cursor as string | null };
}
