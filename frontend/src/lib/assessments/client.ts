import {
  parseAssessmentDetail,
  parseAssessmentList,
  type AssessmentDetail,
  type AssessmentFieldErrors,
  type AssessmentMetadataField,
  type AssessmentMetadataInput,
  type AssessmentListItem,
  type SuccessParser,
} from "@/lib/assessments/types";

const METADATA_FIELDS = new Set<AssessmentMetadataField>([
  "title",
  "description",
  "instructions",
  "subject",
  "grade_level",
  "duration_minutes",
]);

export type AssessmentClientResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      fieldErrors: AssessmentFieldErrors;
    };

function firstSafeError(value: unknown): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === "string" && candidate.length <= 300
    ? candidate
    : null;
}

async function parseFieldErrors(
  response: Response,
): Promise<AssessmentFieldErrors> {
  if (response.status !== 400) {
    return {};
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {};
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }

  const errors: AssessmentFieldErrors = {};
  for (const [field, messages] of Object.entries(value)) {
    if (!METADATA_FIELDS.has(field as AssessmentMetadataField)) {
      continue;
    }
    const message = firstSafeError(messages);
    if (message) {
      errors[field as AssessmentMetadataField] = message;
    }
  }
  return errors;
}

async function requestAssessment<T>(
  path: string,
  parser: SuccessParser<T>,
  options: {
    method?: "GET" | "POST" | "PATCH";
    body?: AssessmentMetadataInput;
    signal: AbortSignal;
  },
): Promise<AssessmentClientResult<T>> {
  const method = options.method ?? "GET";
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
    ...(options.body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options.body),
        }
      : {}),
  });

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      fieldErrors: await parseFieldErrors(response),
    };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: 502, fieldErrors: {} };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, fieldErrors: {} };
}

export function parseAssessmentRouteId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function loadAssessmentList(
  signal: AbortSignal,
): Promise<AssessmentClientResult<AssessmentListItem[]>> {
  return requestAssessment("/api/assessments", parseAssessmentList, {
    signal,
  });
}

export function loadAssessment(
  assessmentId: number,
  signal: AbortSignal,
): Promise<AssessmentClientResult<AssessmentDetail>> {
  return requestAssessment(
    `/api/assessments/${assessmentId}`,
    parseAssessmentDetail,
    { signal },
  );
}

export function createAssessment(
  metadata: AssessmentMetadataInput,
  signal: AbortSignal,
): Promise<AssessmentClientResult<AssessmentDetail>> {
  return requestAssessment("/api/assessments", parseAssessmentDetail, {
    method: "POST",
    body: metadata,
    signal,
  });
}

export function updateAssessment(
  assessmentId: number,
  metadata: AssessmentMetadataInput,
  signal: AbortSignal,
): Promise<AssessmentClientResult<AssessmentDetail>> {
  return requestAssessment(
    `/api/assessments/${assessmentId}`,
    parseAssessmentDetail,
    { method: "PATCH", body: metadata, signal },
  );
}
