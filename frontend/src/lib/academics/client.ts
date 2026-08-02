import { parseSkillList, type SkillRecord } from "@/lib/academics/types";

export type SkillListResult =
  | { ok: true; status: number; data: SkillRecord[] }
  | { ok: false; status: number };

export async function loadSkillList(
  signal: AbortSignal,
): Promise<SkillListResult> {
  const response = await fetch("/api/academics/skills", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    return { ok: false, status: response.status };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: 502 };
  }

  const data = parseSkillList(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}
