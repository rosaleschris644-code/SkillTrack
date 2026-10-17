import {
  isIntegrityId, parseIntegrityApiError, parseIntegritySignalInput, parseIntegritySignalReceipt,
  parseIntegrityStudentPolicy, parseIntegrityTeacherPolicy, parseIntegrityTeacherSummary,
  type IntegrityApiError, type IntegritySignalInput,
} from "./integrity";

export type IntegrityClientResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: IntegrityApiError | null };

const failed = (status: number): { ok: false; status: number; error: null } => ({ ok: false, status, error: null });
const cancelled = (error: unknown, signal?: AbortSignal) => Boolean(signal?.aborted)
  || (typeof error === "object" && error !== null && "name" in error && error.name === "AbortError");

async function requestIntegrity<T>(path: string, parser: (value: unknown) => T | null,
  signal?: AbortSignal, method: "GET" | "PATCH" | "POST" = "GET", body?: object): Promise<IntegrityClientResult<T>> {
  signal?.throwIfAborted();
  let response: Response;
  let value: unknown;
  try {
    response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", signal,
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    signal?.throwIfAborted();
  } catch (error) {
    if (cancelled(error, signal)) throw error;
    return failed(503);
  }
  try {
    value = await response.json();
    signal?.throwIfAborted();
  } catch (error) {
    if (cancelled(error, signal)) throw error;
    return failed(response.ok ? 502 : response.status);
  }
  if (!response.ok) return { ok: false, status: response.status, error: parseIntegrityApiError(value, response.status) };
  const data = (response.status === 200 || (method === "POST" && response.status === 201)) ? parser(value) : null;
  if (!data) return failed(502);
  if (method === "POST" && parseIntegritySignalReceipt(value)?.created !== (response.status === 201)) return failed(502);
  return { ok: true, status: response.status, data };
}

export async function loadTeacherIntegrityPolicy(assessmentId: number, signal?: AbortSignal) {
  if (!isIntegrityId(assessmentId)) return failed(404);
  return requestIntegrity(`/api/assessments/${assessmentId}/integrity-policy`, parseIntegrityTeacherPolicy, signal);
}

export async function updateTeacherIntegrityPolicy(assessmentId: number, input: { tracking_enabled: boolean }, signal?: AbortSignal) {
  if (!isIntegrityId(assessmentId)) return failed(404);
  const body = parseIntegrityTeacherPolicy(input);
  if (!body) return failed(400);
  return requestIntegrity(`/api/assessments/${assessmentId}/integrity-policy`, parseIntegrityTeacherPolicy, signal, "PATCH", body);
}

export async function loadStudentIntegrityPolicy(assignmentId: number, signal?: AbortSignal) {
  if (!isIntegrityId(assignmentId)) return failed(404);
  return requestIntegrity(`/api/assessments/assigned/${assignmentId}/integrity`, parseIntegrityStudentPolicy, signal);
}

export async function recordStudentIntegritySignal(assignmentId: number, input: IntegritySignalInput, signal?: AbortSignal) {
  if (!isIntegrityId(assignmentId)) return failed(404);
  const body = parseIntegritySignalInput(input);
  if (!body) return failed(400);
  // Caller owns the UUID and exact Attempt. No automatic telemetry retries.
  return requestIntegrity(`/api/assessments/assigned/${assignmentId}/integrity`,
    (value) => parseIntegritySignalReceipt(value, body.event_id), signal, "POST", body);
}

export async function loadTeacherIntegritySummary(assessmentId: number, submissionId: number, signal?: AbortSignal) {
  if (!isIntegrityId(assessmentId) || !isIntegrityId(submissionId)) return failed(404);
  return requestIntegrity(`/api/assessments/${assessmentId}/submissions/${submissionId}/integrity`, parseIntegrityTeacherSummary, signal);
}
