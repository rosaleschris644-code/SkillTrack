import { parseStudentPickerList, type StudentPickerRecord } from "@/lib/accounts/types";

export type StudentPickerResult =
  | { ok: true; status: number; data: StudentPickerRecord[] }
  | { ok: false; status: number };

export async function loadStudentPicker(
  signal: AbortSignal,
): Promise<StudentPickerResult> {
  const response = await fetch("/api/auth/students", {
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

  const data = parseStudentPickerList(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}
