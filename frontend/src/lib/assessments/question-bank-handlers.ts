import "server-only";

import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseAddQuestionFromBankApiError,
  parseAddQuestionFromBankInput,
  parseQuestionBankCreateApiError,
  parseQuestionBankCreateInput,
  parseQuestionBankDetail,
  parseQuestionBankDetailApiError,
  parseQuestionBankListApiError,
  parseQuestionBankListQuery,
  parseQuestionBankPage,
  parseQuestionBankUpdateApiError,
  parseQuestionBankUpdateInput,
  parseSaveQuestionToBankApiError,
  parseSaveQuestionToBankInput,
} from "@/lib/assessments/question-bank";
import { parseQuestionRecord } from "@/lib/assessments/types";
import { readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { authJsonResponse } from "@/lib/auth/responses";

const INVALID_REQUEST = {
  code: "question_bank.invalid_request",
  detail: "The Question Bank request is invalid.",
} as const;
const INVALID_FILTER = {
  code: "question_bank.invalid_filter",
  detail: "The Question Bank filters are invalid.",
} as const;

const CREATE_ERROR_STATUSES = new Set([400, 409]);
const LIST_ERROR_STATUSES = new Set([400]);
const DETAIL_ERROR_STATUSES = new Set([404]);
const UPDATE_ERROR_STATUSES = new Set([400, 404]);
const CREATED_STATUS = new Set([201]);
const OK_STATUS = new Set([200]);
const EMPTY_STATUS = new Set([204]);
const ADD_FROM_BANK_ERROR_STATUSES = new Set([400, 404, 409]);
const SAVE_TO_BANK_ERROR_STATUSES = new Set([400, 404, 409]);

export async function handleQuestionBankList(request: Request): Promise<Response> {
  const parsedQuery = parseQuestionBankListQuery(new URL(request.url).searchParams);
  if (!parsedQuery) {
    return authJsonResponse(INVALID_FILTER, { status: 400 });
  }
  const query = parsedQuery.toString();
  return requestAssessmentBackend({
    path: `/api/assessments/question-bank/${query ? `?${query}` : ""}`,
    method: "GET",
    parseSuccess: parseQuestionBankPage,
    expectedSuccessStatuses: OK_STATUS,
    passthroughErrorStatuses: LIST_ERROR_STATUSES,
    parsePassthroughError: parseQuestionBankListApiError,
  });
}

export async function handleQuestionBankCreate(request: Request): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const body = await readJsonObject(request);
  if (body.error) return body.error;
  const parsed = parseQuestionBankCreateInput(body.body);
  if (!parsed) {
    return authJsonResponse(INVALID_REQUEST, { status: 400 });
  }
  return requestAssessmentBackend({
    path: "/api/assessments/question-bank/",
    method: "POST",
    body: { ...parsed },
    parseSuccess: parseQuestionBankDetail,
    expectedSuccessStatuses: CREATED_STATUS,
    passthroughErrorStatuses: CREATE_ERROR_STATUSES,
    parsePassthroughError: parseQuestionBankCreateApiError,
  });
}

export function handleQuestionBankDetail(itemId: number): Promise<Response> {
  return requestAssessmentBackend({
    path: `/api/assessments/question-bank/${itemId}/`,
    method: "GET",
    parseSuccess: parseQuestionBankDetail,
    expectedSuccessStatuses: OK_STATUS,
    passthroughErrorStatuses: DETAIL_ERROR_STATUSES,
    parsePassthroughError: parseQuestionBankDetailApiError,
  });
}

export async function handleQuestionBankUpdate(
  request: Request,
  itemId: number,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const body = await readJsonObject(request);
  if (body.error) return body.error;
  const parsed = parseQuestionBankUpdateInput(body.body);
  if (!parsed) {
    return authJsonResponse(INVALID_REQUEST, { status: 400 });
  }
  return requestAssessmentBackend({
    path: `/api/assessments/question-bank/${itemId}/`,
    method: "PATCH",
    body: { ...parsed },
    parseSuccess: parseQuestionBankDetail,
    expectedSuccessStatuses: OK_STATUS,
    passthroughErrorStatuses: UPDATE_ERROR_STATUSES,
    parsePassthroughError: parseQuestionBankUpdateApiError,
  });
}

export async function handleQuestionBankDelete(
  request: Request,
  itemId: number,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  return requestAssessmentBackend({
    path: `/api/assessments/question-bank/${itemId}/`,
    method: "DELETE",
    expectsEmpty: true,
    expectedSuccessStatuses: EMPTY_STATUS,
    passthroughErrorStatuses: DETAIL_ERROR_STATUSES,
    parsePassthroughError: parseQuestionBankDetailApiError,
  });
}

export async function handleAddQuestionFromBank(
  request: Request,
  assessmentId: number,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const body = await readJsonObject(request);
  if (body.error) return body.error;
  const parsed = parseAddQuestionFromBankInput(body.body);
  if (!parsed) {
    return authJsonResponse(INVALID_REQUEST, { status: 400 });
  }
  return requestAssessmentBackend({
    path: `/api/assessments/${assessmentId}/questions/from-bank/`,
    method: "POST",
    body: { ...parsed },
    parseSuccess: parseQuestionRecord,
    expectedSuccessStatuses: CREATED_STATUS,
    passthroughErrorStatuses: ADD_FROM_BANK_ERROR_STATUSES,
    parsePassthroughError: parseAddQuestionFromBankApiError,
  });
}

export async function handleSaveQuestionToBank(
  request: Request,
): Promise<Response> {
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const body = await readJsonObject(request);
  if (body.error) return body.error;
  const parsed = parseSaveQuestionToBankInput(body.body);
  if (!parsed) {
    return authJsonResponse(INVALID_REQUEST, { status: 400 });
  }
  return requestAssessmentBackend({
    path: "/api/assessments/question-bank/from-question/",
    method: "POST",
    body: { ...parsed },
    parseSuccess: parseQuestionBankDetail,
    expectedSuccessStatuses: CREATED_STATUS,
    passthroughErrorStatuses: SAVE_TO_BANK_ERROR_STATUSES,
    parsePassthroughError: parseSaveQuestionToBankApiError,
  });
}
