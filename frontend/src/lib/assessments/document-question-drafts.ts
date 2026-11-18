import "server-only";

import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { withGenerationRetryAfter } from "@/lib/assessments/question-generation";
import {
  AI_QUESTION_DRAFT_DIFFICULTIES,
  parseDocumentQuestionDraftApiError,
  parseDocumentQuestionDraftGenerateResult,
  type AiQuestionDraftCount,
  type AiQuestionDraftDifficulty,
  type AiQuestionDraftApiError,
} from "@/lib/assessments/types";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { authJsonResponse } from "@/lib/auth/responses";

const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
const DOCUMENT_FIELDS = new Set(["file", "skill_id", "difficulty", "count", "question_type"]);
const DOCUMENT_ERROR_STATUSES = new Set([400, 409, 429, 502, 503]);
const DOCUMENT_SUCCESS_STATUSES = new Set([200]);

const DOCUMENT_MIME_TYPES = {
  ".docx": new Set([
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
  ]),
  ".pdf": new Set(["application/pdf", "application/octet-stream"]),
} as const;

type DocumentExtension = keyof typeof DOCUMENT_MIME_TYPES;

interface ParsedDocumentForm {
  questionType?: import("./types").QuestionType;
  body: FormData;
  skillId: number;
  difficulty: AiQuestionDraftDifficulty;
  count: AiQuestionDraftCount;
}

type DocumentFormResult =
  | { ok: true; value: ParsedDocumentForm }
  | { ok: false; response: Response };

function documentError(
  code: string,
  detail: string,
  status = 400,
): Response {
  const body: AiQuestionDraftApiError = { code, detail };
  return authJsonResponse(body, { status });
}

function invalidRequest(): DocumentFormResult {
  return {
    ok: false,
    response: documentError(
      "document_generation.invalid_request",
      "The document generation request is invalid.",
    ),
  };
}

function invalidFile(): DocumentFormResult {
  return {
    ok: false,
    response: documentError(
      "document.invalid_file",
      "Upload one valid DOCX or PDF file.",
    ),
  };
}

function parseStrictPositiveInteger(value: FormDataEntryValue | undefined) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function fileExtension(filename: string): DocumentExtension | null {
  const lastSeparator = Math.max(
    filename.lastIndexOf("/"),
    filename.lastIndexOf("\\"),
  );
  const basename = filename.slice(lastSeparator + 1);
  const dot = basename.lastIndexOf(".");
  if (dot <= 0) {
    return null;
  }
  const extension = basename.slice(dot).toLowerCase();
  return extension === ".docx" || extension === ".pdf" ? extension : null;
}

async function parseDocumentForm(request: Request): Promise<DocumentFormResult> {
  const contentType = request.headers.get("content-type")?.toLowerCase();
  if (contentType?.split(";", 1)[0].trim() !== "multipart/form-data") {
    return invalidRequest();
  }

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return invalidRequest();
  }

  const values = new Map<string, FormDataEntryValue>();
  for (const [field, value] of incoming.entries()) {
    if (!DOCUMENT_FIELDS.has(field)) {
      return invalidRequest();
    }
    if (values.has(field)) {
      return field === "file" ? invalidFile() : invalidRequest();
    }
    values.set(field, value);
  }

  const file = values.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return invalidFile();
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      response: documentError(
        "document.too_large",
        "The document must be 4 MiB or smaller.",
      ),
    };
  }

  const extension = fileExtension(file.name);
  if (!extension) {
    return {
      ok: false,
      response: documentError(
        "document.unsupported_type",
        "This document type is not supported.",
      ),
    };
  }
  const mimeType = file.type.split(";", 1)[0].trim().toLowerCase();
  if (!DOCUMENT_MIME_TYPES[extension].has(mimeType)) {
    return invalidFile();
  }

  const skillId = parseStrictPositiveInteger(values.get("skill_id"));
  if (skillId === null) {
    return {
      ok: false,
      response: documentError(
        "ai_draft.invalid_skill",
        "Select an active skill.",
      ),
    };
  }

  const difficulty = values.get("difficulty");
  if (
    typeof difficulty !== "string" ||
    !AI_QUESTION_DRAFT_DIFFICULTIES.some((value) => value === difficulty)
  ) {
    return {
      ok: false,
      response: documentError(
        "ai_draft.invalid_difficulty",
        "Select easy, medium, or hard difficulty.",
      ),
    };
  }
  const parsedDifficulty = difficulty as AiQuestionDraftDifficulty;

  const parsedCount = parseStrictPositiveInteger(values.get("count"));
  if (parsedCount === null || parsedCount > 3) {
    return {
      ok: false,
      response: documentError(
        "ai_draft.invalid_count",
        "Select a draft count from 1 to 3.",
      ),
    };
  }
  const count = parsedCount as AiQuestionDraftCount;

  const body = new FormData();
  const questionType = values.get("question_type");
  if (questionType !== undefined) {
    if (typeof questionType !== "string" || !["MCQ", "TRUE_FALSE", "SHORT_ANSWER", "ENUMERATION", "ESSAY"].includes(questionType)) return invalidRequest();
    body.set("question_type", questionType);
  }
  body.set("file", file, file.name);
  body.set("skill_id", String(skillId));
  body.set("difficulty", parsedDifficulty);
  body.set("count", String(count));

  return {
    ok: true,
    value: { body, skillId, difficulty: parsedDifficulty, count,
      ...(questionType ? { questionType: questionType as import("./types").QuestionType } : {}) },
  };
}

export async function handleDocumentQuestionDraftGeneration(
  request: Request,
  assessmentId: number,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const parsed = await parseDocumentForm(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { body, skillId, difficulty, count } = parsed.value;
  return withGenerationRetryAfter(requestAssessmentBackend({
    path: `/api/assessments/${assessmentId}/ai-question-drafts/generate-from-document/`,
    method: "POST",
    body,
    parseSuccess: (value) =>
      parseDocumentQuestionDraftGenerateResult(value, {
        questionType: parsed.value.questionType,
        skillId,
        difficulty,
        count,
      }),
    expectedSuccessStatuses: DOCUMENT_SUCCESS_STATUSES,
    passthroughErrorStatuses: DOCUMENT_ERROR_STATUSES,
    typedPassthroughErrorStatuses: DOCUMENT_ERROR_STATUSES,
    parsePassthroughError: parseDocumentQuestionDraftApiError,
  }));
}
