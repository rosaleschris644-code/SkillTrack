import "server-only";

import { requestAccountsBackend } from "@/lib/accounts/backend";
import {
  BULK_IMPORT_KINDS,
  parseBulkImportConflict,
  parseBulkImportRequestErrors,
  type BulkImportKind,
  type SuccessParser,
} from "@/lib/accounts/types";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { authJsonResponse } from "@/lib/auth/responses";

const MAX_BULK_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
const ALLOWED_FIELDS = new Set([
  "kind",
  "file",
  "section_id",
  "start_date",
  "end_date",
  "verify_relationships",
]);
const STUDENT_CONTEXT_FIELDS = [
  "section_id",
  "start_date",
  "end_date",
] as const;

type ParsedBulkImportForm =
  | { ok: true; body: FormData }
  | { ok: false; response: Response };

function isBulkImportKind(value: unknown): value is BulkImportKind {
  return (
    typeof value === "string" &&
    BULK_IMPORT_KINDS.some((kind) => kind === value)
  );
}

function fieldError(field: string, message: string): ParsedBulkImportForm {
  return {
    ok: false,
    response: authJsonResponse({ [field]: [message] }, { status: 400 }),
  };
}

async function parseBulkImportForm(
  request: Request,
  confirm: boolean,
): Promise<ParsedBulkImportForm> {
  const contentType = request.headers.get("content-type")?.toLowerCase();
  if (contentType?.split(";", 1)[0].trim() !== "multipart/form-data") {
    return fieldError("file", "Submit this request as multipart form data.");
  }

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return fieldError("file", "Upload a readable multipart form.");
  }

  const values = new Map<string, FormDataEntryValue>();
  for (const [field, value] of incoming.entries()) {
    if (!ALLOWED_FIELDS.has(field)) {
      return fieldError("non_field_errors", "This request has unknown fields.");
    }
    if (values.has(field)) {
      return fieldError(field, "Submit this field only once.");
    }
    values.set(field, value);
  }

  const rawKind = values.get("kind");
  if (!isBulkImportKind(rawKind)) {
    return fieldError("kind", "Select a valid import kind.");
  }
  const kind: BulkImportKind = rawKind;
  const attestation = values.get("verify_relationships");
  if (kind === "PARENT_GUARDIAN" && confirm) {
    if (attestation !== "true") {
      return fieldError("verify_relationships", "Confirm that you verified the Parent and learner relationships.");
    }
  } else if (attestation !== undefined) {
    return fieldError("verify_relationships", "This field is not allowed for this import step.");
  }

  const file = values.get("file");
  if (!(file instanceof File)) {
    return fieldError("file", "Upload a file.");
  }
  if (file.size > MAX_BULK_IMPORT_FILE_BYTES) {
    return fieldError("file", "The upload must be 2 MiB or smaller.");
  }

  if (kind === "STUDENT_ROSTER") {
    for (const requiredField of ["section_id", "start_date"] as const) {
      const value = values.get(requiredField);
      if (typeof value !== "string" || value.length === 0) {
        return fieldError(requiredField, "This field is required.");
      }
    }
    const endDate = values.get("end_date");
    if (endDate !== undefined && typeof endDate !== "string") {
      return fieldError("end_date", "Enter a valid value.");
    }
  } else {
    for (const field of STUDENT_CONTEXT_FIELDS) {
      if (values.has(field)) {
        return fieldError(
          field,
          "This field is only allowed for student roster imports.",
        );
      }
    }
  }

  const body = new FormData();
  body.set("kind", kind);
  body.set("file", file, file.name);
  if (kind === "STUDENT_ROSTER") {
    body.set("section_id", values.get("section_id") as string);
    body.set("start_date", values.get("start_date") as string);
    const endDate = values.get("end_date");
    if (typeof endDate === "string") {
      body.set("end_date", endDate);
    }
  }
  if (kind === "PARENT_GUARDIAN" && confirm) body.set("verify_relationships", "true");
  return { ok: true, body };
}

function parseBulkImportError(status: number, value: unknown): unknown | null {
  if (status === 400) {
    return parseBulkImportRequestErrors(value);
  }
  if (status === 409) {
    return parseBulkImportConflict(value);
  }
  return null;
}

export async function handleBulkImportMutation<T>(
  request: Request,
  djangoPath: string,
  successParser: SuccessParser<T>,
  allowConflict: boolean,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const parsed = await parseBulkImportForm(request, allowConflict);
  if (!parsed.ok) {
    return parsed.response;
  }

  const passthroughStatuses = allowConflict
    ? new Set([400, 409])
    : new Set([400]);
  return requestAccountsBackend({
    path: djangoPath,
    method: "POST",
    body: parsed.body,
    parseSuccess: successParser,
    passthroughErrorStatuses: passthroughStatuses,
    typedPassthroughErrorStatuses: passthroughStatuses,
    parsePassthroughError: parseBulkImportError,
  });
}
