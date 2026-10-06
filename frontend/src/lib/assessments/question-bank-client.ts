import {
  buildQuestionBankListQuery,
  parseAddQuestionFromBankApiError,
  parseQuestionBankApiError,
  parseQuestionBankDetail,
  parseQuestionBankPage,
  parseSaveQuestionToBankApiError,
  type QuestionBankApiError,
  type QuestionBankCreateInput,
  type QuestionBankDetail,
  type QuestionBankListFilters,
  type QuestionBankPage,
  type SaveQuestionToBankInput,
  type QuestionBankUpdateInput,
} from "@/lib/assessments/question-bank";
import { parseQuestionRecord, type QuestionRecord } from "@/lib/assessments/types";

export type QuestionBankClientResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: QuestionBankApiError | null };

async function safeJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function requestQuestionBank<T>(
  path: string,
  parser: (value: unknown) => T | null,
  options: {
    signal: AbortSignal;
    method?: "GET" | "POST" | "PATCH";
    body?: QuestionBankCreateInput | QuestionBankUpdateInput | SaveQuestionToBankInput;
  },
): Promise<QuestionBankClientResult<T>> {
  const response = await fetch(path, {
    method: options.method ?? "GET",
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
  const value = await safeJson(response);
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: parseQuestionBankApiError(value, response.status),
    };
  }
  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export function listQuestionBankItems(
  filters: QuestionBankListFilters,
  signal: AbortSignal,
): Promise<QuestionBankClientResult<QuestionBankPage>> {
  const query = buildQuestionBankListQuery(filters);
  return requestQuestionBank(
    `/api/assessments/question-bank${query ? `?${query}` : ""}`,
    parseQuestionBankPage,
    { signal },
  );
}

export function getQuestionBankItem(
  itemId: number,
  signal: AbortSignal,
): Promise<QuestionBankClientResult<QuestionBankDetail>> {
  return requestQuestionBank(
    `/api/assessments/question-bank/${itemId}`,
    parseQuestionBankDetail,
    { signal },
  );
}

export function createQuestionBankItem(
  input: QuestionBankCreateInput,
  signal: AbortSignal,
): Promise<QuestionBankClientResult<QuestionBankDetail>> {
  return requestQuestionBank(
    "/api/assessments/question-bank",
    parseQuestionBankDetail,
    { method: "POST", body: input, signal },
  );
}

export function updateQuestionBankItem(
  itemId: number,
  input: QuestionBankUpdateInput,
  signal: AbortSignal,
): Promise<QuestionBankClientResult<QuestionBankDetail>> {
  return requestQuestionBank(
    `/api/assessments/question-bank/${itemId}`,
    parseQuestionBankDetail,
    { method: "PATCH", body: input, signal },
  );
}

export async function deleteQuestionBankItem(
  itemId: number,
  signal: AbortSignal,
): Promise<QuestionBankClientResult<null>> {
  const response = await fetch(`/api/assessments/question-bank/${itemId}`, {
    method: "DELETE",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (response.status === 204) {
    return { ok: true, status: 204, data: null };
  }
  const value = await safeJson(response);
  return {
    ok: false,
    status: response.status,
    error: parseQuestionBankApiError(value, response.status),
  };
}

export async function addQuestionFromBank(
  assessmentId: number,
  bankItemId: number,
  signal: AbortSignal,
): Promise<QuestionBankClientResult<QuestionRecord>> {
  const response = await fetch(
    `/api/assessments/${assessmentId}/questions/from-bank`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bank_item_id: bankItemId }),
    },
  );
  const value = await safeJson(response);
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: parseAddQuestionFromBankApiError(value, response.status),
    };
  }
  if (response.status !== 201) {
    return { ok: false, status: 502, error: null };
  }
  const data = parseQuestionRecord(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export async function saveQuestionToBank(
  input: SaveQuestionToBankInput,
  signal: AbortSignal,
): Promise<QuestionBankClientResult<QuestionBankDetail>> {
  const response = await fetch(
    "/api/assessments/question-bank/from-question",
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  const value = await safeJson(response);
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: parseSaveQuestionToBankApiError(value, response.status),
    };
  }
  if (response.status !== 201) {
    return { ok: false, status: 502, error: null };
  }
  const data = parseQuestionBankDetail(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}
