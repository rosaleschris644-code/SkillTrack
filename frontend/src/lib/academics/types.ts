export interface SkillRecord {
  id: number;
  name: string;
}

export type SuccessParser<T> = (value: unknown) => T | null;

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

export function parseSkillRecord(value: unknown): SkillRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name } = value;
  if (!isIntegerAtLeast(id, 1) || !isString(name)) {
    return null;
  }

  return { id, name };
}

export function parseSkillList(value: unknown): SkillRecord[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const parsed = [];
  for (const item of value) {
    const parsedItem = parseSkillRecord(item);
    if (!parsedItem) {
      return null;
    }
    parsed.push(parsedItem);
  }

  return parsed;
}
