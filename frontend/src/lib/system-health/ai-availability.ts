const statuses = ["ONLINE", "LIMITED", "OFFLINE", "UNKNOWN"] as const;
export type AiAvailabilityStatus = typeof statuses[number];

export interface AiAvailability {
  status: AiAvailabilityStatus;
  checked_at: string;
  valid_for_seconds: number;
}

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match || match[1].startsWith("0000") || !Number.isFinite(Date.parse(value))) return false;
  const wall = new Date(match[1] + "Z");
  return Number.isFinite(wall.valueOf()) && wall.toISOString().slice(0, 19) === match[1];
}

export function parseAiAvailability(value: unknown): AiAvailability | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) ||
      Object.keys(value).length !== 3) return null;
  const { status, checked_at, valid_for_seconds } = value as Record<string, unknown>;
  if (!statuses.some((known) => known === status) || !validTimestamp(checked_at) ||
      typeof valid_for_seconds !== "number" || !Number.isSafeInteger(valid_for_seconds) ||
      valid_for_seconds < 1 || valid_for_seconds > 120) return null;
  return { status: status as AiAvailabilityStatus, checked_at, valid_for_seconds };
}
