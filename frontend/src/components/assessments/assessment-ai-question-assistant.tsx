"use client";

import {
  CircleAlert,
  CircleCheck,
  FileUp,
  LoaderCircle,
  RotateCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SkillRecord } from "@/lib/academics/types";
import type { SkillLoadState } from "@/components/assessments/assessment-question-editor";
import {
  approveAiQuestionDraft,
  approveAiQuestionBatch,
  generateAssessmentQuestionDraftsFromDocument,
  generateAiQuestionDrafts,
} from "@/lib/assessments/client";
import { saveQuestionToBank } from "@/lib/assessments/question-bank-client";
import { parseTypedDocumentQuestion, trimDjangoWhitespace } from "@/lib/assessments/typed-document-question";
import {
  AI_QUESTION_DRAFT_COUNTS,
  AI_QUESTION_DRAFT_DIFFICULTIES,
  parseAiQuestionBatchInput,
  parseAiQuestionApprovalReceipt,
  type AiQuestionBatchInput,
  type AiQuestionDraft,
  type AiQuestionDraftApiError,
  type AiQuestionDraftChoice,
  type AiQuestionDraftCount,
  THINKING_LEVELS,
  normalizeThinkingLevel,
  type ThinkingLevel,
  type AiQuestionDraftDifficulty,
  type AiQuestionDraftSource,
  type QuestionRecord,
} from "@/lib/assessments/types";

const SELECT_CLASS =
  "mt-2 h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 dark:bg-input/30";

const TEXTAREA_CLASS =
  "mt-2 w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 dark:bg-input/30";

const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
const GENERATION_SOURCE_LABELS: Record<AiQuestionDraftSource, string> = {
  GEMINI: "Gemini",
  GROQ: "Groq",
  CEREBRAS: "Cerebras",
  CLOUDFLARE: "Cloudflare",
  RULE_BASED: "Rule-based template fallback",
};
const DOCUMENT_MIME_TYPES = {
  ".docx": new Set([
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
  ]),
  ".pdf": new Set(["application/pdf", "application/octet-stream"]),
} as const;

export type QuestionDraftMode = "topic" | "document";

export interface AssessmentAiQuestionAssistantHandle {
  openMethod: (method: QuestionDraftMode) => void;
}
type AssistantAvailability = "Not checked" | "Available" | "Limited" | "Unavailable";
const DOCUMENT_TYPE_LABELS = {
  MCQ: "Multiple Choice",
  TRUE_FALSE: "True or False",
  SHORT_ANSWER: "Short Answer",
  ENUMERATION: "Enumeration",
  ESSAY: "Essay",
};
const AVAILABILITY_DETAIL: Record<AssistantAvailability, string> = {
  "Not checked": "Question-generation availability is unknown until a request has a reliable outcome.",
  Available: "Your last AI generation request succeeded. Future availability is not guaranteed.",
  Limited: "A backup AI service completed your last request. Future availability is not guaranteed.",
  Unavailable: "AI generation is unavailable for this request. You can continue creating assessments manually. Rule-based templates are not generative AI.",
};
function generationAvailability(source: AiQuestionDraftSource): AssistantAvailability {
  return source === "GEMINI" ? "Available" : source === "RULE_BASED" ? "Unavailable" : "Limited";
}
function failedGenerationAvailability(code?: string): AssistantAvailability {
  return code === "ai_draft.generation_unavailable" || code === "document_generation.invalid_response"
    ? "Unavailable" : "Not checked";
}
type DocumentExtension = keyof typeof DOCUMENT_MIME_TYPES;

const KNOWN_AI_DRAFT_ERROR_CODES = new Set([
  "ai_draft.invalid_request",
  "ai_draft.invalid_topic",
  "ai_draft.invalid_learner_level",
  "ai_draft.invalid_skill",
  "ai_draft.incompatible_skill",
  "ai_draft.invalid_difficulty",
  "ai_draft.invalid_count",
  "ai_draft.invalid_approval_content",
  "ai_draft.generation_unavailable",
  "ai_draft.conflict",
]);

function aiDraftErrorMessage(
  status: number,
  error: AiQuestionDraftApiError | null,
): string {
  if (status === 429) {
    return error?.retry_after
      ? `Too many question generation requests. Try again in ${error.retry_after} seconds.`
      : "Too many question generation requests. Please wait before trying again.";
  }
  if (error?.code === "ai_draft.generation_in_progress") {
    return "Question generation is already in progress for this assessment. Please wait.";
  }
  if (error && KNOWN_AI_DRAFT_ERROR_CODES.has(error.code)) {
    return error.detail;
  }
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "The AI question assistant is available only to the teacher who owns this draft.";
  }
  if (status === 404) {
    return "This draft assessment is unavailable or no longer editable.";
  }
  if (status === 503) {
    return "Question generation is temporarily unavailable. Please try again.";
  }
  return "We could not complete this action. Please try again.";
}

function documentDraftErrorMessage(
  status: number,
  error: AiQuestionDraftApiError | null,
): string {
  if (status === 429 || error?.code === "ai_draft.generation_in_progress") {
    return aiDraftErrorMessage(status, error);
  }
  if (error?.code === "document.invalid_file") {
    return "Choose a valid DOCX or PDF file.";
  }
  if (error?.code === "document.unsupported_type") {
    return "Choose a DOCX or PDF file.";
  }
  if (error?.code === "document.too_large") {
    return "This file is too large. Choose a file up to 4 MB.";
  }
  if (error?.code === "document.malformed") {
    return "This document could not be read. Choose another DOCX or PDF.";
  }
  if (error?.code === "document.encrypted") {
    return "Password-protected documents are not supported.";
  }
  if (error?.code === "document.page_limit_exceeded") {
    return "This PDF is too long. Choose one with 100 pages or fewer.";
  }
  if (error?.code === "document.no_extractable_text") {
    return "This PDF doesn't contain readable text. Try a text-based PDF or DOCX.";
  }
  if (error?.code === "document.extracted_text_too_large") {
    return "This document contains too much text. Choose a shorter document.";
  }
  if (error?.code === "document.unsafe_container") {
    return "This document contains unsupported content. Choose another file.";
  }
  if (
    error?.code === "ai_draft.invalid_skill" ||
    error?.code === "ai_draft.incompatible_skill"
  ) {
    return "The selected Skill is no longer available for this assessment.";
  }
  if (
    error?.code === "ai_draft.invalid_difficulty" ||
    error?.code === "ai_draft.invalid_count" ||
    error?.code === "document_generation.invalid_request"
  ) {
    return "Check the selected file and generation settings, then try again.";
  }
  if (error?.code === "document_generation.invalid_response") {
    return "The generated questions could not be validated. Try again.";
  }
  if (error?.code === "ai_draft.generation_unavailable") {
    return "Question generation is temporarily unavailable. Try again.";
  }
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Document question generation is available only to the teacher who owns this draft.";
  }
  if (status === 404) {
    return "This draft assessment is unavailable or no longer editable.";
  }
  if (status === 503) {
    return "Question generation is temporarily unavailable. Try again.";
  }
  return "We could not generate questions from this document. Try again.";
}

function documentExtension(filename: string): DocumentExtension | null {
  const lastSeparator = Math.max(
    filename.lastIndexOf("/"),
    filename.lastIndexOf("\\"),
  );
  const basename = filename.slice(lastSeparator + 1);
  const dot = basename.lastIndexOf(".");
  if (dot <= 0) return null;
  const extension = basename.slice(dot).toLowerCase();
  return extension === ".docx" || extension === ".pdf" ? extension : null;
}

function validateDocumentFile(file: File): string | null {
  if (file.size === 0) {
    return "This file is empty. Choose another DOCX or PDF.";
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return "This file is too large. Choose a file up to 4 MB.";
  }
  const extension = documentExtension(file.name);
  if (!extension) return "Choose a DOCX or PDF file.";
  const mimeType = file.type.split(";", 1)[0].trim().toLowerCase();
  if (!DOCUMENT_MIME_TYPES[extension].has(mimeType)) {
    return "This file does not match its DOCX or PDF type.";
  }
  return null;
}

import { DocumentQuestionDraftFields } from "./document-question-draft-fields";

interface DraftForm {
  questionData?: import("@/lib/assessments/types").TypedDocumentQuestion;
  sourceQuote?: string;
  thinkingLevel?: ThinkingLevel;
  thinkingSuggested: boolean;
  source: AiQuestionDraftSource;
  draftId: string;
  prompt: string;
  points: number;
  explanation: string;
  difficulty: AiQuestionDraftDifficulty;
  skillId: number;
  skillName: string;
  choices: AiQuestionDraftChoice[];
  editing: boolean;
  reviewOpened: boolean;
}

function toDraftForm(draft: AiQuestionDraft, source: AiQuestionDraftSource): DraftForm {
  const thinking = source === "RULE_BASED" ? undefined : normalizeThinkingLevel(draft.thinking_level);
  return {
    questionData: draft.question_data,
    sourceQuote: draft.source_quote,
    thinkingLevel: thinking,
    thinkingSuggested: thinking !== undefined,
    source,
    draftId: draft.draft_id,
    prompt: draft.prompt,
    points: draft.points,
    explanation: draft.explanation,
    difficulty: draft.difficulty,
    skillId: draft.skill.id,
    skillName: draft.skill.name,
    choices: draft.choices.map((choice) => ({ ...choice })),
    editing: false,
    reviewOpened: false,
  };
}

function canSubmitDraft(draft: DraftForm): boolean {
  if (draft.questionData) return parseAiQuestionBatchInput({
    operation_id: "00000000-0000-4000-8000-000000000000", drafts: [draftPayload(draft)],
  }) !== null;
  if (!draft.prompt.trim()) return false;
  if (!Number.isInteger(draft.points) || draft.points < 1 || draft.points > 100) {
    return false;
  }
  if (draft.choices.length !== 4) return false;
  if (draft.choices.some((choice) => !choice.text.trim())) return false;
  if (draft.choices.filter((choice) => choice.is_correct).length !== 1) return false;
  return parseAiQuestionBatchInput({ operation_id: "00000000-0000-4000-8000-000000000000",
    drafts: [draftPayload(draft)] }) !== null;
}

function draftPayload(draft: DraftForm) {
  return { ...(draft.questionData ? { question_data: draft.questionData } : {}),
    draft_id: draft.draftId, prompt: draft.prompt.trim(), points: draft.points,
    skill_id: draft.skillId, choices: draft.choices.map((choice) => ({
      text: choice.text.trim(), is_correct: choice.is_correct,
    })) };
}

interface BatchOperation {
  assessmentId: number;
  contextKey: string;
  input: AiQuestionBatchInput;
  drafts: DraftForm[];
  state: "confirm" | "pending" | "uncertain" | "conflict" | "confirmed" | "rejected";
  error: string | null;
  questionIds?: number[];
  beforeIds?: ReadonlySet<number>;
}

type PendingAction =
  | { kind: "generate" }
  | { kind: "generate-document" }
  | { kind: "add"; draftId: string }
  | { kind: "save-to-bank"; questionId: number };

type SingleRecovery = { draft: DraftForm; receiptId?: number; error: string };

interface ApprovedQuestionBankSave {
  assessmentId: number;
  question: QuestionRecord;
  difficulty: AiQuestionDraftDifficulty;
  creationRequestId: string;
  state: "ready" | "saving" | "saved" | "error";
  error: string | null;
}

function bankSaveErrorMessage(status: number, code?: string): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Question Bank management is available only to teachers.";
  if (status === 404) return "This assessment question is no longer available.";
  if (code === "question_bank.invalid_source") {
    return "This question can no longer be saved to Question Bank.";
  }
  if (code === "question_bank.idempotency_conflict") {
    return "This save request conflicts with an existing Question Bank item.";
  }
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not save this question to Question Bank. Please try again.";
}

interface AssessmentAiQuestionAssistantProps {
  ref?: Ref<AssessmentAiQuestionAssistantHandle>;
  onHide?: () => void;
  workspaceVisible?: boolean;
  assessmentId: number;
  availableSkills: SkillRecord[];
  skillLoadState: SkillLoadState;
  skillLoadError: string | null;
  onRetrySkillLoad: () => void;
  curriculumContext: AssessmentCurriculumContext | null;
  curriculumSubjectId?: number | null;
  onQuestionAdded: (question: QuestionRecord) => void;
  onBatchAdded?: (count: number, expectedIds?: readonly number[]) => Promise<QuestionRecord[] | null>;
  onBatchLockChange?: (locked: boolean) => void;
  canStartMutation?: () => boolean;
  readSavedQuestionIds?: () => ReadonlySet<number>;
}

export interface AssessmentCurriculumContext {
  frameworkCode: string;
  frameworkName: string;
  subjectName: string;
  gradeLevelName: string;
  isActive: boolean;
}

export function AssessmentAiQuestionAssistant({
  ref,
  onHide,
  workspaceVisible = true,
  assessmentId,
  availableSkills,
  skillLoadState,
  skillLoadError,
  onRetrySkillLoad,
  curriculumContext,
  curriculumSubjectId,
  onQuestionAdded,
  onBatchAdded,
  onBatchLockChange,
  canStartMutation,
  readSavedQuestionIds,
}: AssessmentAiQuestionAssistantProps) {
  const [mode, setMode] = useState<QuestionDraftMode>("topic");
  const [isOpen, setIsOpen] = useState(!onHide);
  const [availability, setAvailability] = useState<AssistantAvailability>("Not checked");
  const [topic, setTopic] = useState("");
  const [learnerLevel, setLearnerLevel] = useState("");
  const [skillId, setSkillId] = useState("");
  const [difficulty, setDifficulty] = useState<AiQuestionDraftDifficulty>("medium");
  const [count, setCount] = useState<AiQuestionDraftCount>(1);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState<keyof typeof DOCUMENT_TYPE_LABELS>("MCQ");
  const [documentFileError, setDocumentFileError] = useState<string | null>(null);
  const [documentResetMessage, setDocumentResetMessage] = useState<string | null>(
    null,
  );
  const [documentReviewStarted, setDocumentReviewStarted] = useState(false);
  const [regeneratingDraftIds, setRegeneratingDraftIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [regenerateErrors, setRegenerateErrors] = useState<
    Record<string, string>
  >({});

  const [drafts, setDrafts] = useState<DraftForm[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [configurationOpen, setConfigurationOpen] = useState(true);
  const [submittedSummary, setSubmittedSummary] = useState<string | null>(null);
  const [draftScope, setDraftScope] = useState<string | null>(null);
  const [replacement, setReplacement] = useState<{ apply: () => void } | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});
  const [approvedQuestions, setApprovedQuestions] = useState<
    ApprovedQuestionBankSave[]
  >([]);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [reviewed, setReviewed] = useState<Record<string, string>>({});
  const [batch, setBatch] = useState<BatchOperation | null>(null);
  const [singleRecovery, setSingleRecovery] = useState<SingleRecovery | null>(null);
  const [singleNotice, setSingleNotice] = useState<string | null>(null);
  const singleRecoveryRef = useRef<SingleRecovery | null>(null);
  const singleControllerRef = useRef<AbortController | null>(null);
  const [batchSuccess, setBatchSuccess] = useState<string | null>(null);
  const batchRef = useRef<BatchOperation | null>(null);
  const approvalLockRef = useRef(false);
  const batchBusyRef = useRef(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const batchTriggerRef = useRef<HTMLButtonElement>(null);
  const batchConfirmRef = useRef<HTMLButtonElement>(null);
  const batchSuccessRef = useRef<HTMLParagraphElement>(null);
  const assistantHeadingRef = useRef<HTMLHeadingElement>(null);
  const draftReviewHeadingRef = useRef<HTMLHeadingElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const scope = JSON.stringify([assessmentId, curriculumSubjectId ?? curriculumContext]);
  const contextKey = JSON.stringify([scope, curriculumContext,
    availableSkills.map((skill) => skill.id), skillLoadState]);
  const [reviewContextKey, setReviewContextKey] = useState(contextKey);
  if (reviewContextKey !== contextKey) {
    setReviewContextKey(contextKey);
    setReviewed({});
    setBatchSuccess(null);
    if (batch?.state === "confirm") setBatch(null);
  }
  const currentContextRef = useRef(contextKey);
  const contextEpochRef = useRef(0);
  const currentAssessmentRef = useRef(assessmentId);
  useLayoutEffect(() => {
    if (currentContextRef.current !== contextKey) contextEpochRef.current += 1;
    currentContextRef.current = contextKey;
    currentAssessmentRef.current = assessmentId;
    if (batchRef.current?.state === "confirm" && batchRef.current.contextKey !== contextKey) {
      batchRef.current = null;
      onBatchLockChange?.(false);
    }
  }, [contextKey, assessmentId, onBatchLockChange]);
  useEffect(() => () => onBatchLockChange?.(false), [onBatchLockChange]);
  useEffect(() => {
    if (batch?.state === "confirm") batchConfirmRef.current?.focus();
    if ((!batch || batch.state === "confirm") && !singleRecovery && pendingAction?.kind !== "add") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [batch, pendingAction, singleRecovery]);

  const mountedRef = useRef(true);
  const modeRef = useRef<QuestionDraftMode>("topic");
  const originalsRef = useRef<Map<string, DraftForm>>(new Map());
  const topicGenerationControllerRef = useRef<AbortController | null>(null);
  const topicGenerationVersionRef = useRef(0);
  const documentGenerationControllerRef = useRef<AbortController | null>(null);
  const documentContextVersionRef = useRef(0);
  const regenerationControllersRef = useRef<Map<string, AbortController>>(
    new Map(),
  );
  const bankSavePendingRef = useRef(false);
  const bankSaveGenerationRef = useRef(0);
  const bankSaveControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const regenerationControllers = regenerationControllersRef.current;
    return () => {
      mountedRef.current = false;
      topicGenerationVersionRef.current += 1;
      topicGenerationControllerRef.current?.abort();
      documentContextVersionRef.current += 1;
      documentGenerationControllerRef.current?.abort();
      for (const controller of regenerationControllers.values()) {
        controller.abort();
      }
      regenerationControllers.clear();
      bankSaveGenerationRef.current += 1;
      bankSaveControllerRef.current?.abort();
      singleControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    bankSaveControllerRef.current?.abort();
    bankSaveControllerRef.current = null;
    bankSavePendingRef.current = false;
  }, [assessmentId]);

  // Derived at render time rather than synced via an effect: once the
  // teacher picks a skill, `skillId` itself takes over; until then, the
  // first available skill is used as the select's value without an extra
  // render pass.
  const defaultSkillId = availableSkills.length > 0 ? String(availableSkills[0].id) : "";
  const selectedSkillId = availableSkills.some(
    (skill) => String(skill.id) === skillId,
  )
    ? skillId
    : defaultSkillId;

  const disabled = pendingAction !== null || batch !== null || singleRecovery !== null;
  const documentControlsDisabled =
    batch !== null || singleRecovery !== null || pendingAction?.kind === "add" || pendingAction?.kind === "save-to-bank";
  const skillLoadBlocked =
    skillLoadState !== "loaded" || availableSkills.length === 0;
  const canGenerate =
    Boolean(topic.trim()) && Boolean(selectedSkillId) && !skillLoadBlocked;
  const canGenerateFromDocument =
    documentFile !== null &&
    documentFileError === null &&
    Boolean(selectedSkillId) &&
    !skillLoadBlocked;

  function abortDocumentRequests() {
    setAvailability("Not checked");
    documentContextVersionRef.current += 1;
    documentGenerationControllerRef.current?.abort();
    documentGenerationControllerRef.current = null;
    for (const controller of regenerationControllersRef.current.values()) {
      controller.abort();
    }
    regenerationControllersRef.current.clear();
    setRegeneratingDraftIds(new Set());
  }

  function clearDraftReview(message: string | null = null) {
    originalsRef.current.clear();
    setDrafts([]);
    setSelectedDraftId(null);
    setSubmittedSummary(null);
    setDraftScope(null);
    setConfigurationOpen(true);
    setAddErrors({});
    setRegenerateErrors({});
    setDocumentReviewStarted(false);
    setDocumentResetMessage(message);
  }

  function confirmReplacement(apply: () => void, replacesDrafts = drafts.length > 0) {
    if (approvalLockRef.current || batchRef.current || singleRecoveryRef.current || bankSavePendingRef.current) return;
    if (onHide && replacesDrafts) {
      setReplacement({ apply });
      return;
    }
    apply();
  }

  function cancelGeneration() {
    topicGenerationVersionRef.current += 1;
    topicGenerationControllerRef.current?.abort();
    topicGenerationControllerRef.current = null;
    abortDocumentRequests();
    setPendingAction((current) => current?.kind === "generate" || current?.kind === "generate-document" ? null : current);
  }

  function resetDocumentContext(message: string | null) {
    const hadDrafts = drafts.length > 0 || documentReviewStarted;
    abortDocumentRequests();
    if (pendingAction?.kind === "generate-document") {
      setPendingAction(null);
    }
    setGenerateError(null);
    clearDraftReview(hadDrafts ? message : null);
  }

  function changeMode(nextMode: QuestionDraftMode) {
    if (batchRef.current || documentControlsDisabled) return;
    if (nextMode === modeRef.current) return;

    topicGenerationVersionRef.current += 1;
    topicGenerationControllerRef.current?.abort();
    topicGenerationControllerRef.current = null;
    abortDocumentRequests();
    if (
      pendingAction?.kind === "generate" ||
      pendingAction?.kind === "generate-document"
    ) {
      setPendingAction(null);
    }
    clearDraftReview();
    setGenerateError(null);
    if (nextMode === "topic") {
      setDocumentFile(null);
      setDocumentFileError(null);
    }
    modeRef.current = nextMode;
    setMode(nextMode);
  }

  useImperativeHandle(ref, () => ({
    openMethod(method) {
      if (method !== modeRef.current && !documentControlsDisabled) confirmReplacement(() => changeMode(method));
      setIsOpen(true);
      window.requestAnimationFrame(() => assistantHeadingRef.current?.focus());
    },
  }));

  function acceptGenerated(result: { source: AiQuestionDraftSource; drafts: AiQuestionDraft[] }, summary: string) {
    const forms = result.drafts.map((draft) => toDraftForm(draft, result.source));
    originalsRef.current = new Map(forms.map((form) => [form.draftId, form]));
    setDrafts(forms);
    setSelectedDraftId(forms[0]?.draftId ?? null);
    setSubmittedSummary(summary);
    setDraftScope(scope);
    setConfigurationOpen(forms.length === 0);
    setAddErrors({});
    if (onHide && forms.length > 0) requestAnimationFrame(() => {
      const heading = draftReviewHeadingRef.current;
      if (heading && !heading.closest("[hidden]")) heading.focus();
    });
  }

  function handleDocumentFileChange(file: File | null) {
    if (batchRef.current) return;
    resetDocumentContext(
      "Previous generated questions were cleared for the new file.",
    );
    if (!file) {
      setDocumentFile(null);
      setDocumentFileError(null);
      return;
    }
    const error = validateDocumentFile(file);
    if (error) {
      setDocumentFile(null);
      setDocumentFileError(error);
      return;
    }
    setDocumentFile(file);
    setDocumentFileError(null);
  }

  function changeDocumentSkill(value: string) {
    if (batchRef.current) return;
    if (value === selectedSkillId) return;
    resetDocumentContext(
      "Previous generated questions were cleared because the Skill changed.",
    );
    setSkillId(value);
  }

  function changeDocumentDifficulty(value: AiQuestionDraftDifficulty) {
    if (batchRef.current) return;
    if (value === difficulty) return;
    resetDocumentContext(
      "Previous generated questions were cleared because the difficulty changed.",
    );
    setDifficulty(value);
  }

  function changeDocumentCount(value: AiQuestionDraftCount) {
    if (batchRef.current) return;
    if (value === count) return;
    resetDocumentContext(
      "Previous generated questions were cleared because the question count changed.",
    );
    setCount(value);
  }

  async function runGenerate() {
    if (!canGenerate || pendingAction || batchRef.current || singleRecoveryRef.current ||
        approvalLockRef.current || bankSavePendingRef.current || topicGenerationControllerRef.current) return;
    setReviewed({});
    setBatchSuccess(null);
    const trimmedTopic = topic.trim();
    const parsedSkillId = Number(selectedSkillId);
    if (!trimmedTopic || !Number.isInteger(parsedSkillId) || parsedSkillId < 1) {
      return;
    }

    const generation = topicGenerationVersionRef.current + 1;
    const requestContext = contextEpochRef.current;
    const summary = `${trimmedTopic} · ${availableSkills.find(({id}) => id === parsedSkillId)?.name ?? ""} · ${difficulty}`;
    topicGenerationVersionRef.current = generation;
    const controller = new AbortController();
    topicGenerationControllerRef.current = controller;
    setAvailability("Not checked");
    setPendingAction({ kind: "generate" });
    setGenerateError(null);
    try {
      const trimmedLevel = learnerLevel.trim();
      const result = await generateAiQuestionDrafts(
        assessmentId,
        {
          topic: trimmedTopic,
          ...(!curriculumContext && trimmedLevel ? { learner_level: trimmedLevel } : {}),
          skill_id: parsedSkillId,
          difficulty,
          count,
        },
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        !mountedRef.current ||
        requestContext !== contextEpochRef.current ||
        generation !== topicGenerationVersionRef.current ||
        modeRef.current !== "topic"
      ) {
        return;
      }
      if (result.ok && result.data.drafts.length > 0 &&
          new Set(result.data.drafts.map(({draft_id}) => draft_id)).size === result.data.drafts.length &&
          result.data.drafts.every((draft) => !draft.question_data && draft.skill.id === parsedSkillId)) {
        setAvailability(generationAvailability(result.data.source));
        acceptGenerated(result.data, summary);
      } else if (!result.ok) {
        setAvailability(failedGenerationAvailability(result.error?.code));
        setGenerateError(aiDraftErrorMessage(result.status, result.error));
      } else {
        setGenerateError("The generated questions could not be validated. Try again.");
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (
        mountedRef.current &&
        requestContext === contextEpochRef.current &&
        generation === topicGenerationVersionRef.current &&
        modeRef.current === "topic"
      ) {
        setGenerateError(aiDraftErrorMessage(0, null));
      }
    } finally {
      if (
        generation === topicGenerationVersionRef.current &&
        topicGenerationControllerRef.current === controller
      ) {
        topicGenerationControllerRef.current = null;
      }
      if (
        mountedRef.current &&
        generation === topicGenerationVersionRef.current &&
        modeRef.current === "topic"
      ) {
        setPendingAction(null);
      }
    }
  }

  async function runDocumentGenerate() {
    if (
      !canGenerateFromDocument || pendingAction || singleRecoveryRef.current ||
      batchRef.current ||
      approvalLockRef.current ||
      bankSavePendingRef.current ||
      documentGenerationControllerRef.current ||
      !documentFile
    ) {
      return;
    }
    const parsedSkillId = Number(selectedSkillId);
    if (
      !Number.isSafeInteger(parsedSkillId) ||
      parsedSkillId < 1 ||
      validateDocumentFile(documentFile)
    ) {
      return;
    }

    const controller = new AbortController();
    const contextVersion = documentContextVersionRef.current;
    const requestContext = contextEpochRef.current;
    const summary = `${documentFile.name} · ${availableSkills.find(({id}) => id === parsedSkillId)?.name ?? ""} · ${difficulty}`;
    documentGenerationControllerRef.current = controller;
    setAvailability("Not checked");
    setPendingAction({ kind: "generate-document" });
    setReviewed({});
    setBatchSuccess(null);
    setGenerateError(null);
    setDocumentResetMessage(null);

    try {
      const result = await generateAssessmentQuestionDraftsFromDocument(
        assessmentId,
        {
          file: documentFile,
          ...(documentType !== "MCQ" ? { questionType: documentType } : {}),
          skillId: parsedSkillId,
          difficulty,
          count,
        },
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        !mountedRef.current ||
        requestContext !== contextEpochRef.current ||
        contextVersion !== documentContextVersionRef.current ||
        modeRef.current !== "document"
      ) {
        return;
      }
      if (result.ok) {
        setAvailability(generationAvailability(result.data.source));
        acceptGenerated(result.data, summary);
        setRegenerateErrors({});
        setDocumentReviewStarted(true);
      } else {
        setAvailability(failedGenerationAvailability(result.error?.code));
        setGenerateError(documentDraftErrorMessage(result.status, result.error));
      }
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        requestContext !== contextEpochRef.current ||
        (reason instanceof DOMException && reason.name === "AbortError") ||
        contextVersion !== documentContextVersionRef.current
      ) {
        return;
      }
      if (mountedRef.current && modeRef.current === "document") {
        setGenerateError(documentDraftErrorMessage(0, null));
      }
    } finally {
      if (documentGenerationControllerRef.current === controller) {
        documentGenerationControllerRef.current = null;
        if (
          mountedRef.current &&
          contextVersion === documentContextVersionRef.current &&
          modeRef.current === "document"
        ) {
          setPendingAction(null);
        }
      }
    }
  }

  async function regenerateDocumentDraft(draftId: string) {
    if (
      modeRef.current !== "document" ||
      pendingAction ||
      batchRef.current ||
      singleRecoveryRef.current ||
      approvalLockRef.current ||
      bankSavePendingRef.current ||
      documentGenerationControllerRef.current ||
      draftScope !== scope ||
      regenerationControllersRef.current.has(draftId) ||
      !documentFile
    ) {
      return;
    }
    const target = drafts.find((draft) => draft.draftId === draftId);
    if (!target) return;
    invalidateReview(draftId);

    const parsedSkillId = target.skillId;
    const contextVersion = documentContextVersionRef.current;
    const requestContext = contextEpochRef.current;
    const controller = new AbortController();
    regenerationControllersRef.current.set(draftId, controller);
    setAvailability("Not checked");
    setRegeneratingDraftIds((current) => new Set(current).add(draftId));
    setRegenerateErrors((current) => {
      const next = { ...current };
      delete next[draftId];
      return next;
    });

    try {
      const result = await generateAssessmentQuestionDraftsFromDocument(
        assessmentId,
        {
          file: documentFile,
          skillId: parsedSkillId,
          difficulty: target.difficulty,
          ...(target.questionData ? { questionType: target.questionData.question_type } : {}),
          count: 1,
        },
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        !mountedRef.current ||
        requestContext !== contextEpochRef.current ||
        contextVersion !== documentContextVersionRef.current ||
        regenerationControllersRef.current.get(draftId) !== controller ||
        modeRef.current !== "document"
      ) {
        return;
      }
      if (!result.ok) {
        setAvailability(failedGenerationAvailability(result.error?.code));
        setRegenerateErrors((current) => ({
          ...current,
          [draftId]: documentDraftErrorMessage(result.status, result.error),
        }));
        return;
      }

      const generated = result.data.drafts[0];
      if (!generated || drafts.some((draft) => draft.draftId === generated.draft_id && draft.draftId !== draftId)) {
        setRegenerateErrors((current) => ({
          ...current,
          [draftId]: "The generated question could not be validated. Try again.",
        }));
        return;
      }
      const replacement = toDraftForm(generated, result.data.source);
      setAvailability(generationAvailability(result.data.source));
      setDrafts((current) => {
        if (!current.some((draft) => draft.draftId === draftId)) return current;
        originalsRef.current.delete(draftId);
        originalsRef.current.set(replacement.draftId, replacement);
        return current.map((draft) =>
          draft.draftId === draftId ? replacement : draft,
        );
      });
      setSelectedDraftId((current) => current === draftId ? replacement.draftId : current);
      setRegenerateErrors((current) => {
        const next = { ...current };
        delete next[draftId];
        return next;
      });
      setAddErrors((current) => {
        const next = { ...current };
        delete next[draftId];
        return next;
      });
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        requestContext !== contextEpochRef.current ||
        (reason instanceof DOMException && reason.name === "AbortError") ||
        contextVersion !== documentContextVersionRef.current ||
        regenerationControllersRef.current.get(draftId) !== controller ||
        modeRef.current !== "document"
      ) {
        return;
      }
      if (mountedRef.current) {
        // Availability follows eligible completions, including uncertain
        // failures after another concurrent regeneration has succeeded.
        setAvailability("Not checked");
        setRegenerateErrors((current) => ({
          ...current,
          [draftId]: documentDraftErrorMessage(0, null),
        }));
      }
    } finally {
      if (regenerationControllersRef.current.get(draftId) === controller) {
        regenerationControllersRef.current.delete(draftId);
        if (mountedRef.current) {
          setRegeneratingDraftIds((current) => {
            const next = new Set(current);
            next.delete(draftId);
            return next;
          });
        }
      }
    }
  }

  function acceptAddedQuestion(question: QuestionRecord, draft: DraftForm) {
    originalsRef.current.delete(draft.draftId);
    setDrafts((current) => current.filter((item) => item.draftId !== draft.draftId));
    setApprovedQuestions((current) => [
      ...current.filter((item) => item.question.id !== question.id),
      { assessmentId, question, difficulty: draft.difficulty,
        creationRequestId: crypto.randomUUID(), state: "ready", error: null },
    ]);
  }

  function updateSingleRecovery(recovery: SingleRecovery | null) {
    singleRecoveryRef.current = recovery;
    setSingleRecovery(recovery);
    onBatchLockChange?.(recovery !== null || batchRef.current !== null);
  }

  async function verifySingle(recovery: SingleRecovery) {
    const receiptId = recovery.receiptId;
    const saved = await onBatchAdded?.(receiptId === undefined ? 0 : 1,
      receiptId === undefined ? undefined : [receiptId]);
    if (!mountedRef.current || currentAssessmentRef.current !== assessmentId ||
        singleRecoveryRef.current !== recovery) return;
    const savedQuestion = saved?.find(({ id }) => id === receiptId);
    if (!saved || (receiptId !== undefined && !savedQuestion)) {
      updateSingleRecovery({ ...recovery, error: "The latest saved draft could not verify this addition. Retry the saved draft check." });
      return;
    }
    if (savedQuestion) {
      acceptAddedQuestion(savedQuestion, recovery.draft);
      setSingleNotice("Question added. Assessment refreshed.");
    } else {
      setSingleNotice("Latest draft reloaded. The addition is still unconfirmed. Review the saved questions before adding again.");
    }
    updateSingleRecovery(null);
  }

  async function retrySingleVerification() {
    const recovery = singleRecoveryRef.current;
    if (!recovery || approvalLockRef.current) return;
    approvalLockRef.current = true;
    setPendingAction({ kind: "add", draftId: recovery.draft.draftId });
    try {
      await verifySingle(recovery);
    } catch {
      if (mountedRef.current && singleRecoveryRef.current === recovery) {
        updateSingleRecovery({ ...recovery, error: "The latest saved draft could not be checked. Try again." });
      }
    } finally {
      approvalLockRef.current = false;
      if (mountedRef.current) setPendingAction(null);
    }
  }

  async function handleAdd(draftId: string) {
    if (pendingAction || batchRef.current || singleRecoveryRef.current || approvalLockRef.current ||
        bankSavePendingRef.current || topicGenerationControllerRef.current || documentGenerationControllerRef.current ||
        regenerationControllersRef.current.has(draftId) || (canStartMutation && !canStartMutation())) return;
    const draft = drafts.find((item) => item.draftId === draftId);
    if (!draft || draftScope !== scope || !canSubmitDraft(draft) || skillLoadBlocked ||
        !availableSkills.some(({ id }) => id === draft.skillId) ||
        (draft.source === "RULE_BASED" && !draft.reviewOpened)) return;
    const payload = draftPayload(draft);
    const questionData = draft.questionData
      ? parseTypedDocumentQuestion(draft.questionData, draft.points, trimDjangoWhitespace)
      : null;
    if (draft.questionData && !questionData) return;
    // The receipt must describe the same normalized content sent to Django.
    const input = questionData
      ? { ...payload, prompt: trimDjangoWhitespace(draft.prompt), question_data: questionData }
      : payload;
    const beforeIds = readSavedQuestionIds?.();
    const startRecovery = () => updateSingleRecovery({
      draft, error: "The addition could not be confirmed. Check the saved draft before trying again.",
    });
    approvalLockRef.current = true;
    onBatchLockChange?.(true);
    setSingleNotice(null);
    setPendingAction({ kind: "add", draftId });
    setAddErrors((prev) => {
      const next = { ...prev };
      delete next[draftId];
      return next;
    });
    const controller = new AbortController();
    singleControllerRef.current = controller;
    let confirmation: SingleRecovery | null = null;
    try {
      const result = await approveAiQuestionDraft(assessmentId, input, controller.signal);
      if (!mountedRef.current || currentAssessmentRef.current !== assessmentId || controller.signal.aborted) return;
      if (result.ok) {
        if (beforeIds && onBatchAdded) {
          const receipt = parseAiQuestionApprovalReceipt(result.data, input);
          if (result.status !== 201 || !receipt || beforeIds.has(result.data.id)) {
            startRecovery();
            return;
          }
          confirmation = { draft, receiptId: result.data.id, error: "Question received. Checking the saved draft." };
          updateSingleRecovery(confirmation);
          await verifySingle(confirmation);
        } else {
          acceptAddedQuestion(result.data, draft);
          onQuestionAdded(result.data);
        }
      } else if (beforeIds && (result.status === 0 || result.status === 408 || result.status >= 500)) {
        startRecovery();
      } else {
        setAddErrors((prev) => ({
          ...prev,
          [draftId]: aiDraftErrorMessage(result.status, result.error),
        }));
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (mountedRef.current && currentAssessmentRef.current === assessmentId) {
        if (confirmation) {
          updateSingleRecovery({ ...confirmation, error: "The latest saved draft could not be checked. Try again." });
          return;
        }
        if (beforeIds) {
          startRecovery();
          return;
        }
        setAddErrors((prev) => ({
          ...prev,
          [draftId]: aiDraftErrorMessage(0, null),
        }));
      }
    } finally {
      if (singleControllerRef.current === controller) singleControllerRef.current = null;
      approvalLockRef.current = false;
      if (mountedRef.current) {
        setPendingAction(null);
        if (!singleRecoveryRef.current) onBatchLockChange?.(false);
      }
    }
  }

  async function handleSaveToBank(questionId: number) {
    if (bankSavePendingRef.current || pendingAction || batchRef.current || singleRecoveryRef.current || approvalLockRef.current) return;
    const candidate = approvedQuestions.find(
      (item) =>
        item.assessmentId === assessmentId &&
        item.question.id === questionId &&
        item.state !== "saved",
    );
    if (!candidate) return;

    bankSavePendingRef.current = true;
    const generation = bankSaveGenerationRef.current + 1;
    bankSaveGenerationRef.current = generation;
    const controller = new AbortController();
    bankSaveControllerRef.current = controller;
    const resetAbortedCandidate = () => {
      if (
        !mountedRef.current ||
        generation !== bankSaveGenerationRef.current
      ) {
        return;
      }
      setApprovedQuestions((prev) =>
        prev.map((item) =>
          item.assessmentId === candidate.assessmentId &&
          item.question.id === questionId &&
          item.state === "saving"
            ? { ...item, state: "ready", error: null }
            : item,
        ),
      );
    };
    controller.signal.addEventListener("abort", resetAbortedCandidate, {
      once: true,
    });
    setPendingAction({ kind: "save-to-bank", questionId });
    setApprovedQuestions((prev) =>
      prev.map((item) =>
        item.question.id === questionId
          ? { ...item, state: "saving", error: null }
          : item,
      ),
    );

    try {
      const result = await saveQuestionToBank(
        {
          question_id: candidate.question.id,
          creation_request_id: candidate.creationRequestId,
          difficulty: candidate.difficulty,
        },
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        !mountedRef.current ||
        generation !== bankSaveGenerationRef.current
      ) {
        return;
      }
      setApprovedQuestions((prev) =>
        prev.map((item) =>
          item.question.id === questionId
            ? result.ok
              ? { ...item, state: "saved", error: null }
              : {
                  ...item,
                  state: "error",
                  error: bankSaveErrorMessage(result.status, result.error?.code),
                }
            : item,
        ),
      );
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError") ||
        !mountedRef.current ||
        generation !== bankSaveGenerationRef.current
      ) {
        return;
      }
      setApprovedQuestions((prev) =>
        prev.map((item) =>
          item.question.id === questionId
            ? { ...item, state: "error", error: bankSaveErrorMessage(0) }
            : item,
        ),
      );
    } finally {
      controller.signal.removeEventListener("abort", resetAbortedCandidate);
      if (generation === bankSaveGenerationRef.current) {
        bankSavePendingRef.current = false;
        bankSaveControllerRef.current = null;
        if (mountedRef.current) setPendingAction(null);
      }
    }
  }

  function handleDiscard(draftId: string) {
    if (pendingAction || batchRef.current || singleRecoveryRef.current || approvalLockRef.current) return;
    invalidateReview(draftId);
    const regeneration = regenerationControllersRef.current.get(draftId);
    if (regeneration) {
      regeneration.abort();
      regenerationControllersRef.current.delete(draftId);
      setRegeneratingDraftIds((current) => {
        const next = new Set(current);
        next.delete(draftId);
        return next;
      });
    }
    originalsRef.current.delete(draftId);
    setDrafts((prev) => prev.filter((item) => item.draftId !== draftId));
    setAddErrors((prev) => {
      const next = { ...prev };
      delete next[draftId];
      return next;
    });
    setRegenerateErrors((prev) => {
      const next = { ...prev };
      delete next[draftId];
      return next;
    });
  }

  function updateDraft(draftId: string, patch: Partial<DraftForm>) {
    if (batchRef.current || singleRecoveryRef.current || approvalLockRef.current || regenerationControllersRef.current.has(draftId)) return;
    invalidateReview(draftId);
    setDrafts((prev) =>
      prev.map((item) => (item.draftId === draftId ? { ...item, ...patch,
        reviewOpened: patch.editing === true || item.reviewOpened } : item)),
    );
  }

  function updateChoiceText(draftId: string, index: number, text: string) {
    if (batchRef.current || singleRecoveryRef.current || approvalLockRef.current || regenerationControllersRef.current.has(draftId)) return;
    invalidateReview(draftId);
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.draftId !== draftId) return item;
        const choices = item.choices.map((choice, choiceIndex) =>
          choiceIndex === index ? { ...choice, text } : choice,
        );
        return { ...item, choices };
      }),
    );
  }

  function setCorrectChoice(draftId: string, index: number) {
    if (batchRef.current || singleRecoveryRef.current || approvalLockRef.current || regenerationControllersRef.current.has(draftId)) return;
    invalidateReview(draftId);
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.draftId !== draftId) return item;
        const choices = item.choices.map((choice, choiceIndex) => ({
          ...choice,
          is_correct: choiceIndex === index,
        }));
        return { ...item, choices };
      }),
    );
  }

  function cancelEditing(draftId: string) {
    if (batchRef.current || singleRecoveryRef.current || approvalLockRef.current || regenerationControllersRef.current.has(draftId)) return;
    invalidateReview(draftId);
    const original = originalsRef.current.get(draftId);
    if (!original) {
      updateDraft(draftId, { editing: false });
      return;
    }
    setDrafts((prev) =>
      prev.map((item) =>
        item.draftId === draftId ? { ...original, editing: false } : item,
      ),
    );
  }

  function invalidateReview(draftId: string) {
    setReviewed((current) => { const next = { ...current }; delete next[draftId]; return next; });
  }
  function reviewSignature(draft: DraftForm) {
    return JSON.stringify([contextKey, draftPayload(draft), draft.explanation, draft.difficulty]);
  }
  const eligible = drafts.filter((draft) => draftScope === scope && !skillLoadBlocked &&
    availableSkills.some((skill) => skill.id === draft.skillId) &&
    canSubmitDraft(draft) && !regeneratingDraftIds.has(draft.draftId) &&
    (draft.source !== "RULE_BASED" || draft.reviewOpened) && reviewed[draft.draftId] === reviewSignature(draft));

  function updateBatch(operation: BatchOperation | null) {
    batchRef.current = operation;
    setBatch(operation);
    onBatchLockChange?.(operation !== null || singleRecoveryRef.current !== null);
  }
  function prepareBatch() {
    if (pendingAction || approvalLockRef.current || batchRef.current || singleRecoveryRef.current ||
        (canStartMutation && !canStartMutation()) ||
        bankSavePendingRef.current || topicGenerationControllerRef.current || documentGenerationControllerRef.current ||
        regenerationControllersRef.current.size || eligible.length < 1 || eligible.length > 3) return;
    const input = parseAiQuestionBatchInput({ operation_id: crypto.randomUUID(), drafts: eligible.map(draftPayload) });
    if (!input) return;
    updateBatch({ assessmentId, contextKey, input, drafts: eligible, state: "confirm", error: null });
    setBatchSuccess(null);
  }
  async function submitBatch() {
    const operation = batchRef.current;
    if (!operation || batchBusyRef.current || approvalLockRef.current || bankSavePendingRef.current || pendingAction) return;
    if (operation.assessmentId !== assessmentId) return;
    if (operation.state === "confirm" && (operation.contextKey !== currentContextRef.current ||
        operation.input.drafts.some((item) => !eligible.some((draft) => draft.draftId === item.draft_id)))) {
      updateBatch(null);
      return;
    }
    batchBusyRef.current = true;
    setBatchBusy(true);
    const controller = new AbortController();
    try {
      let confirmed = operation;
      if (operation.state !== "confirmed") {
        const beforeIds = operation.beforeIds ?? readSavedQuestionIds?.();
        const dispatched = { ...operation, beforeIds };
        updateBatch({ ...dispatched, state: "pending", error: null });
        const result = await approveAiQuestionBatch(operation.assessmentId, operation.input, controller.signal);
        if (!mountedRef.current) return;
        if (!result.ok) {
          const rejected = result.status === 400 && result.error?.code.startsWith("ai_batch.");
          const message = result.status === 401 ? "Your session expired. Sign in, then retry this same operation."
            : result.status === 403 || result.status === 404 ? "Access or draft status changed. Keep this operation and restore access before retrying."
            : rejected ? "The server rejected this batch without adding questions. Retry the same operation or return to review and recheck the Skills and content."
            : result.status === 409 ? "The operation conflicts with current data. Retry only this same operation; do not submit a replacement batch."
            : "The outcome is not confirmed. Keep this page open and retry the same operation; questions may already have been added.";
          updateBatch({ ...dispatched, state: rejected ? "rejected" : result.status === 409 ? "conflict" : "uncertain", error: message });
          return;
        }
        const questionIds = result.data.questions.map((question) => question.id);
        if (beforeIds && questionIds.some((id) => beforeIds.has(id))) {
          updateBatch({ ...dispatched, state: "uncertain", error: "The receipt conflicts with the saved draft. Keep this operation and retry only the same batch." });
          return;
        }
        confirmed = { ...dispatched, state: "confirmed", questionIds, error: null };
        updateBatch(confirmed);
      }
      if (currentAssessmentRef.current !== operation.assessmentId) {
        updateBatch({ ...confirmed, error: "This confirmed operation belongs to another assessment. Return to that assessment to reconcile it." });
        return;
      }
      // Never insert receipt snapshots into the editor or Question Bank UI.
      const currentQuestions = await (readSavedQuestionIds
        ? onBatchAdded?.(operation.input.drafts.length, confirmed.questionIds)
        : onBatchAdded?.(operation.input.drafts.length));
      if (!mountedRef.current) return;
      if (!currentQuestions || (readSavedQuestionIds &&
          confirmed.questionIds?.some((id) => !currentQuestions.some((question) => question.id === id)))) {
        updateBatch({ ...confirmed, error: "The batch was confirmed, but the assessment could not be refreshed. Retry assessment refresh; do not add again." });
        return;
      }
      const ids = new Set(confirmed.questionIds);
      setApprovedQuestions((current) => [...current.filter((item) => !ids.has(item.question.id)),
        ...currentQuestions.filter((question) => ids.has(question.id)).map((question) => ({
          assessmentId: operation.assessmentId, question,
          difficulty: operation.drafts[confirmed.questionIds!.indexOf(question.id)].difficulty,
          creationRequestId: crypto.randomUUID(), state: "ready" as const, error: null,
        }))]);
      const submitted = new Set(operation.input.drafts.map((draft) => draft.draft_id));
      setDrafts((current) => current.filter((draft) => !submitted.has(draft.draftId)));
      submitted.forEach((id) => originalsRef.current.delete(id));
      setReviewed({});
      const addedCount = operation.input.drafts.length;
      setBatchSuccess(`${addedCount} question${addedCount === 1 ? "" : "s"} added in one confirmed operation. Assessment refreshed.`);
      updateBatch(null);
      requestAnimationFrame(() => { if (mountedRef.current) batchSuccessRef.current?.focus(); });
    } catch {
      if (mountedRef.current) updateBatch({ ...(batchRef.current ?? operation),
        state: batchRef.current?.state === "confirmed" ? "confirmed" : "uncertain",
        error: "The outcome or refresh could not be confirmed. Keep this page open and retry the same operation." });
    } finally {
      batchBusyRef.current = false;
      if (mountedRef.current) setBatchBusy(false);
    }
  }

  const inspectedDraft = drafts.find((draft) => draft.draftId === selectedDraftId) ?? drafts[0];
  const shownDrafts = onHide && inspectedDraft ? [inspectedDraft] : drafts;
  const showConfiguration = !onHide || configurationOpen || drafts.length === 0;
  const generate = () => confirmReplacement(() => {
    void (mode === "document" ? runDocumentGenerate() : runGenerate());
  });

  const generationFormId = useId();
  const documentMode = mode === "document";
  const generationPending = pendingAction?.kind === (documentMode ? "generate-document" : "generate");
  const draftType = documentMode ? DOCUMENT_TYPE_LABELS[documentType] : DOCUMENT_TYPE_LABELS.MCQ;
  const draftSummary = `${count} ${draftType.toLowerCase()} ${count === 1 ? "draft" : "drafts"}`;
  const generateButton = (
    <Button type="submit" form={generationFormId} size="lg"
      disabled={documentMode ? !canGenerateFromDocument || pendingAction !== null : !canGenerate || disabled}>
      {generationPending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        : <Sparkles aria-hidden="true" className="size-4" />}
      {documentMode ? (generationPending ? "Generating questions..." : "Generate questions")
        : (generationPending ? "Generating drafts..." : "Generate drafts")}
    </Button>
  );
  const addReviewedButton = (
    <Button ref={batchTriggerRef} type="button"
      disabled={disabled || eligible.length === 0 || regeneratingDraftIds.size > 0}
      onClick={prepareBatch}>
      Add All Reviewed to Assessment
    </Button>
  );
  const curriculum = curriculumContext ? (
    <>
      AI drafts will align with {curriculumContext.frameworkCode} — {curriculumContext.gradeLevelName} — {curriculumContext.subjectName}.
      {!curriculumContext.isActive ? (
        <span className="block text-amber-900 dark:text-amber-200">
          This inactive Subject by grade is retained; its configured context remains authoritative for generation.
        </span>
      ) : null}
    </>
  ) : "This legacy assessment is not linked to a configured Subject by grade. AI Skills use the active global Skill list.";

  const content = (
    <>
      {onHide && drafts.length > 0 ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">{submittedSummary}</p>
          <Button type="button" variant="outline" aria-expanded={showConfiguration} disabled={disabled}
            onClick={() => setConfigurationOpen((current) => !current)}>
            {showConfiguration ? "Hide generation settings" : "Generation settings"}
          </Button>
        </div>
      ) : null}
      {showConfiguration ? (
        <form id={generationFormId} className="@container"
          onSubmit={(event) => {
            event.preventDefault();
            generate();
          }}>
          <div role="group" aria-label="Question creation method"
            className="mb-4 inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border bg-muted/40 p-1">
            <Button type="button" size="sm" variant={documentMode ? "ghost" : "default"}
              aria-pressed={!documentMode} disabled={documentControlsDisabled} onClick={() => changeMode("topic")}>
              <Sparkles aria-hidden="true" className="size-4" />
              {onHide ? "Topic" : "Generate with AI"}
            </Button>
            <Button type="button" size="sm" variant={documentMode ? "default" : "ghost"}
              aria-pressed={documentMode} disabled={documentControlsDisabled} onClick={() => changeMode("document")}>
              <FileUp aria-hidden="true" className="size-4" />
              {onHide ? "Learning material" : "Upload learning material"}
            </Button>
          </div>
          <div className="grid items-start gap-4 @min-[38rem]:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
            <div className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4" aria-labelledby="ai-learning-content">
              <h3 id="ai-learning-content" className="font-semibold">Learning content</h3>
              {documentMode ? (
                <>
                  <div>
                    <Label id="document-draft-file-label" htmlFor="document-draft-file">Learning material</Label>
                    <p id="document-draft-file-guidance" className="mt-1 text-sm text-muted-foreground">
                      Use one DOCX or text-readable PDF up to 4 MiB. Selected text is sent to an external AI provider. Omit unnecessary confidential Student or Parent information.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
                      <input
                        id="document-draft-file"
                        type="file"
                        accept=".docx,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
                        disabled={documentControlsDisabled}
                        aria-labelledby="document-draft-file-label"
                        aria-invalid={documentFileError ? true : undefined}
                        aria-describedby={documentFileError
                          ? "document-draft-file-guidance document-draft-file-error"
                          : "document-draft-file-guidance"}
                        onChange={(event) => {
                          const file = event.target.files?.[0] ?? null;
                          event.target.value = "";
                          confirmReplacement(() => handleDocumentFileChange(file));
                        }}
                        className="peer sr-only"
                      />
                      <Label htmlFor="document-draft-file"
                        className="min-h-9 cursor-pointer rounded-control border border-input bg-control px-3 hover:bg-neutral-surface peer-focus-visible:outline-2 peer-focus-visible:outline-ring peer-disabled:cursor-not-allowed peer-disabled:opacity-60 pointer-coarse:min-h-touch">
                        <FileUp aria-hidden="true" className="size-4" />
                        {documentFile ? "Replace file" : "Choose file"}
                      </Label>
                      {documentFile ? (
                        <>
                          <p className="min-w-0 flex-1 [overflow-wrap:anywhere]" role="status">Selected: {documentFile.name}</p>
                          <Button type="button" variant="ghost" size="sm" disabled={documentControlsDisabled}
                            onClick={() => confirmReplacement(() => handleDocumentFileChange(null))}>Remove file</Button>
                        </>
                      ) : null}
                    </div>
                    {documentFileError ? (
                      <p
                        id="document-draft-file-error"
                        role="alert"
                        className="mt-2 text-sm text-red-800 dark:text-red-300"
                      >
                        {documentFileError}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <Label htmlFor="document-draft-skill">Skill</Label>
                    {availableSkills.length === 0 ? (
                      <div className="mt-2 space-y-2">
                        <p
                          role={skillLoadState === "error" ? "alert" : "status"}
                          className="text-sm text-muted-foreground"
                        >
                          {skillLoadState === "loading"
                            ? "Loading compatible Skills…"
                            : curriculumContext
                              ? skillLoadState === "error"
                                ? skillLoadError ??
                                  "We could not load compatible Skills. Please try again."
                                : "No active Skills are configured for this Subject by grade."
                              : "No active skills are available yet."}
                        </p>
                        {skillLoadState === "error" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={documentControlsDisabled}
                            onClick={onRetrySkillLoad}
                          >
                            <RotateCw aria-hidden="true" className="size-3.5" />
                            Retry
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <select
                        id="document-draft-skill"
                        value={selectedSkillId}
                        disabled={documentControlsDisabled}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value !== selectedSkillId) confirmReplacement(() => changeDocumentSkill(value));
                      }}
                        className={SELECT_CLASS}
                      >
                        {availableSkills.map((skill) => (
                          <option key={skill.id} value={skill.id}>
                            {skill.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <Label htmlFor="ai-draft-topic">Topic</Label>
                    <Input
                      id="ai-draft-topic"
                      value={topic}
                      maxLength={200}
                      disabled={disabled}
                      onChange={(event) => setTopic(event.target.value)}
                      placeholder="e.g. Equivalent fractions"
                      className="mt-2"
                    />
                  </div>

                  {!curriculumContext ? (
                    <div>
                      <Label htmlFor="ai-draft-learner-level">Learner level (optional)</Label>
                      <Input
                        id="ai-draft-learner-level"
                        value={learnerLevel}
                        maxLength={80}
                        disabled={disabled}
                        onChange={(event) => setLearnerLevel(event.target.value)}
                        placeholder="e.g. Grade 5"
                        className="mt-2"
                      />
                    </div>
                  ) : null}

                  <div>
                    <Label htmlFor="ai-draft-skill">Skill</Label>
                    {availableSkills.length === 0 ? (
                      <div className="mt-2 space-y-2">
                        <p role={skillLoadState === "error" ? "alert" : "status"} className="text-sm text-muted-foreground">
                          {skillLoadState === "loading"
                            ? "Loading compatible Skills…"
                            : curriculumContext
                              ? skillLoadState === "error"
                                ? skillLoadError ?? "We could not load compatible Skills. Please try again."
                                : "No active Skills are configured for this Subject by grade."
                              : "No active skills are available yet."}
                        </p>
                        {skillLoadState === "error" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={disabled}
                            onClick={onRetrySkillLoad}
                          >
                            <RotateCw aria-hidden="true" className="size-3.5" />
                            Retry
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <select
                        id="ai-draft-skill"
                        value={selectedSkillId}
                        disabled={disabled}
                        onChange={(event) => setSkillId(event.target.value)}
                        className={SELECT_CLASS}
                      >
                        {availableSkills.map((skill) => (
                          <option key={skill.id} value={skill.id}>
                            {skill.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </>
              )}
            </div>
            <div className="min-w-0 space-y-3 rounded-xl border border-border bg-muted/30 p-4" aria-labelledby="ai-question-settings">
              <h3 id="ai-question-settings" className="font-semibold">Question settings</h3>
              {documentMode ? (
                <>
                  <label className="block text-sm font-medium">Question type
                    <select aria-label="Document question type" value={documentType} disabled={documentControlsDisabled}
                      className={SELECT_CLASS} onChange={(event) => {
                        const value = event.target.value as typeof documentType;
                        if (value === documentType) return;
                        confirmReplacement(() => {
                          resetDocumentContext("Question type changed. Generate a new batch.");
                          setDocumentType(value);
                        });
                      }}>
                      {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{value === "ESSAY" ? "Essay (Teacher-graded rubric)" : label}</option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <dl className="space-y-1">
                  <dt className="text-sm font-medium">Question type</dt>
                  <dd className="rounded-lg border border-border bg-card px-3 py-2 text-sm">Multiple Choice</dd>
                </dl>
              )}
              <div className="grid gap-3 @min-[20rem]:grid-cols-2">
                {documentMode ? (
                  <>
                    <div>
                      <Label htmlFor="document-draft-difficulty">Difficulty</Label>
                      <select
                        id="document-draft-difficulty"
                        value={difficulty}
                        disabled={documentControlsDisabled}
                        onChange={(event) => {
                          const value = event.target.value as AiQuestionDraftDifficulty;
                          if (value !== difficulty) confirmReplacement(() => changeDocumentDifficulty(value));
                        }}
                        className={SELECT_CLASS}
                      >
                        {AI_QUESTION_DRAFT_DIFFICULTIES.map((value) => (
                          <option key={value} value={value}>
                            {value.charAt(0).toUpperCase() + value.slice(1)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <Label htmlFor="document-draft-count">Number of questions</Label>
                      <select
                        id="document-draft-count"
                        value={count}
                        disabled={documentControlsDisabled}
                        onChange={(event) => {
                          const value = Number(event.target.value) as AiQuestionDraftCount;
                          if (value !== count) confirmReplacement(() => changeDocumentCount(value));
                        }}
                        className={SELECT_CLASS}
                      >
                        {AI_QUESTION_DRAFT_COUNTS.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <Label htmlFor="ai-draft-difficulty">Difficulty</Label>
                      <select
                        id="ai-draft-difficulty"
                        value={difficulty}
                        disabled={disabled}
                        onChange={(event) =>
                          setDifficulty(event.target.value as AiQuestionDraftDifficulty)
                        }
                        className={SELECT_CLASS}
                      >
                        {AI_QUESTION_DRAFT_DIFFICULTIES.map((value) => (
                          <option key={value} value={value}>
                            {value.charAt(0).toUpperCase() + value.slice(1)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <Label htmlFor="ai-draft-count">Number of drafts</Label>
                      <select
                        id="ai-draft-count"
                        value={count}
                        disabled={disabled}
                        onChange={(event) =>
                          setCount(Number(event.target.value) as AiQuestionDraftCount)
                        }
                        className={SELECT_CLASS}
                      >
                        {AI_QUESTION_DRAFT_COUNTS.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          {!onHide ? <div className="mt-4">{generateButton}</div> : null}
        </form>
      ) : null}

      {replacement ? (
        <div role="group" aria-label="Replace generated drafts" className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-3">
          <p className="basis-full text-sm">Replace the current unsaved drafts, including any edits?</p>
          <Button type="button" size="sm" onClick={() => {
            setReplacement(null);
            replacement.apply();
          }}>Replace drafts</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setReplacement(null)}>Keep drafts</Button>
        </div>
      ) : null}

      {pendingAction?.kind === "generate" ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"
        >
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary" />
          Generating question drafts.
        </div>
      ) : null}

      {pendingAction?.kind === "generate-document" ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"
        >
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary" />
          Generating questions from the learning material.
        </div>
      ) : null}

      {documentResetMessage ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-4 text-sm text-muted-foreground"
        >
          {documentResetMessage}
        </p>
      ) : null}

      {generateError ? (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-4 flex flex-wrap items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{generateError}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={generate}
            className="h-8 rounded-lg border-red-300 bg-white px-3 text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
          >
            <RotateCw aria-hidden="true" className="size-3.5" />
            Try again
          </Button>
        </div>
      ) : null}

      {drafts.length > 0 ? (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {Array.from(new Set(drafts.map((draft) => draft.source))).map((source) => (
            <Badge
              key={source}
              variant="outline"
              className={
                source !== "RULE_BASED"
                  ? "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200"
                  : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
              }
            >
              {GENERATION_SOURCE_LABELS[source]}
            </Badge>
          ))}
          {drafts.some((draft) => draft.source === "RULE_BASED") ? (
            <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
              Template fallback — review carefully before adding.
            </span>
          ) : null}
        </div>
      ) : null}

      {drafts.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-y border-border py-3">
          <p className="text-sm text-muted-foreground">{eligible.length} reviewed questions eligible. Review acknowledgments are not factual verification.</p>
          {!onHide ? addReviewedButton : null}
          {batchSuccess ? <p ref={batchSuccessRef} tabIndex={-1} role="status">{batchSuccess}</p> : null}
        </div>
      ) : batchSuccess ? <p ref={batchSuccessRef} tabIndex={-1} role="status" className="mt-4 text-sm">{batchSuccess}</p> : null}
      {singleNotice ? <p role="status" className="mt-3 text-sm">{singleNotice}</p> : null}
      {singleRecovery ? (
        <div className="mt-4 space-y-2 rounded-lg border border-border bg-muted/40 p-3">
          <p role="status" className="text-sm">{singleRecovery.error}</p>
          <Button type="button" variant="outline" disabled={pendingAction !== null}
            onClick={() => void retrySingleVerification()}>Check saved draft after AI addition</Button>
        </div>
      ) : null}
      {batch ? (
        <div role={batch.state === "confirm" ? "group" : "status"} aria-label="Reviewed question batch" className="mt-4 space-y-3 rounded-xl border border-border bg-muted/40 p-4">
          {batch.state === "confirm" ? <>
            <p>Add {batch.input.drafts.length} reviewed questions to this assessment in one atomic operation? Unreviewed questions are excluded.</p>
            <Button ref={batchConfirmRef} type="button" className="min-h-11 rounded-xl"
              onClick={() => void submitBatch()}>Confirm add reviewed questions</Button>
            <Button type="button" variant="outline" onClick={() => {
              updateBatch(null);
              requestAnimationFrame(() => { if (mountedRef.current) batchTriggerRef.current?.focus(); });
            }}>Cancel batch</Button>
          </> : <>
            <p>{batch.state === "pending" ? `Adding ${batch.input.drafts.length} questions atomically…`
              : batch.state === "confirmed" && batchBusy ? "Batch confirmed. Refreshing the authoritative assessment…"
              : "Keep this page open until the operation and assessment refresh are resolved. Leaving this page can lose its retry information."}</p>
            {batch.error ? <p role="alert">{batch.error}</p> : null}
            <Button type="button" disabled={batch.state === "pending" || batchBusy || batch.assessmentId !== assessmentId}
              onClick={() => void submitBatch()}>{batch.state === "confirmed" ? "Retry assessment refresh" : "Retry same batch operation"}</Button>
            {batch.state === "rejected" ? <Button type="button" variant="outline" disabled={batchBusy}
              onClick={() => {
                setReviewed({});
                updateBatch(null);
                onRetrySkillLoad();
                requestAnimationFrame(() => {
                  if (mountedRef.current && assistantHeadingRef.current?.isConnected) {
                    assistantHeadingRef.current.focus();
                  }
                });
              }}>Return to review — no questions added</Button> : null}
          </>}
        </div>
      ) : null}

      {drafts.length > 0 ? (
        <div className={onHide ? "@container mt-4" : "mt-4"}>
          <div className={onHide ? "grid min-w-0 gap-3 @min-[42rem]:grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)]" : ""}>
          {onHide ? (
            <nav aria-label="Generated question drafts" className="min-w-0">
              <h3 ref={draftReviewHeadingRef} tabIndex={-1} className="mb-2 text-sm font-semibold">Unsaved drafts ({drafts.length})</h3>
              <ul className="grid gap-2">
                {drafts.map((draft, index) => {
                  const active = draft.draftId === inspectedDraft?.draftId;
                  return (
                    <li key={draft.draftId} className="min-w-0">
                      <button type="button" aria-current={active ? "true" : undefined}
                        aria-label={`Draft ${index + 1}: ${draft.prompt}`}
                        onClick={() => setSelectedDraftId(draft.draftId)}
                        className={`flex min-h-11 w-full min-w-0 items-start gap-2 rounded-lg border p-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring ${active ? "border-primary bg-selection" : "border-border hover:bg-muted"}`}>
                        <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full text-xs font-semibold ${active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{index + 1}</span>
                        <span className="min-w-0">
                          <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{draft.prompt}</span>
                          <span className="block text-xs text-muted-foreground">{draft.points} {draft.points === 1 ? "point" : "points"}{reviewed[draft.draftId] === reviewSignature(draft) ? " · Reviewed" : ""}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          ) : null}
          <ul aria-label={onHide ? "Selected generated draft" : undefined} className="min-w-0 space-y-3">
          {shownDrafts.map((draft) => (
            <li key={draft.draftId}>
              <DraftCard
                onChangeQuestionData={(questionData) => updateDraft(draft.draftId, { questionData })}
                draft={draft}
                source={draft.source}
                pending={
                  pendingAction?.kind === "add" && pendingAction.draftId === draft.draftId
                }
                regenerating={regeneratingDraftIds.has(draft.draftId)}
                disabled={disabled}
                error={
                  addErrors[draft.draftId] ??
                  regenerateErrors[draft.draftId] ??
                  null
                }
                canSubmit={draftScope === scope && canSubmitDraft(draft) && !skillLoadBlocked && availableSkills.some(({id}) => id === draft.skillId)}
                reviewed={reviewed[draft.draftId] === reviewSignature(draft)}
                canReview={draftScope === scope && canSubmitDraft(draft) && !skillLoadBlocked &&
                  availableSkills.some((skill) => skill.id === draft.skillId) &&
                  (draft.source !== "RULE_BASED" || draft.reviewOpened)}
                onReview={(checked) => {
                  if (batchRef.current) return;
                  if (checked) setReviewed((current) => ({ ...current, [draft.draftId]: reviewSignature(draft) }));
                  else invalidateReview(draft.draftId);
                }}
                onEdit={() => updateDraft(draft.draftId, { editing: true })}
                onCancelEdit={() => cancelEditing(draft.draftId)}
                onDiscard={() => handleDiscard(draft.draftId)}
                onRegenerate={mode === "document" ? () => confirmReplacement(
                  () => void regenerateDocumentDraft(draft.draftId),
                  originalsRef.current.get(draft.draftId) !== draft,
                ) : undefined}
                onAdd={() => void handleAdd(draft.draftId)}
                onChangePrompt={(value) => updateDraft(draft.draftId, { prompt: value })}
                onChangePoints={(value) => updateDraft(draft.draftId, { points: value })}
                onChangeThinking={(value) => updateDraft(draft.draftId, { thinkingLevel: value, thinkingSuggested: false })}
                onChangeChoiceText={(index, value) =>
                  updateChoiceText(draft.draftId, index, value)
                }
                onSelectCorrectChoice={(index) => setCorrectChoice(draft.draftId, index)}
              />
            </li>
          ))}
          </ul>
          </div>
        </div>
      ) : null}

      {mode === "document" &&
      documentReviewStarted &&
      drafts.length === 0 &&
      pendingAction?.kind !== "generate-document" ? (
        <p
          role="status"
          className="mt-5 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
        >
          No generated questions remain. Generate a new set when you are ready.
        </p>
      ) : null}

      {approvedQuestions.some((item) => item.assessmentId === assessmentId) ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-foreground">
            Added AI questions
          </h3>
          <ul className="mt-3 space-y-3">
            {approvedQuestions
              .filter((candidate) => candidate.assessmentId === assessmentId)
              .map((candidate) => (
              <li
                key={candidate.question.id}
                className="min-w-0 rounded-xl border border-border bg-card p-4"
              >
                <p className="break-words text-sm leading-6 text-foreground [overflow-wrap:anywhere]">
                  {candidate.question.prompt}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Added to this assessment · {candidate.difficulty.charAt(0).toUpperCase() + candidate.difficulty.slice(1)} difficulty
                </p>
                {candidate.error ? (
                  <p role="alert" className="mt-3 text-sm text-red-800 dark:text-red-300">
                    {candidate.error}
                  </p>
                ) : null}
                {candidate.question.question_type !== "MCQ" ? (
                  <p className="mt-3 text-sm text-muted-foreground">Added to assessment. Question Bank reuse currently supports Multiple Choice only.</p>
                ) : candidate.state === "saved" ? (
                  <p role="status" className="mt-3 flex items-center gap-2 text-sm font-medium text-emerald-800 dark:text-emerald-300">
                    <CircleCheck aria-hidden="true" className="size-4" />
                    Saved to Question Bank
                  </p>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    disabled={disabled}
                    onClick={() => void handleSaveToBank(candidate.question.id)}
                    className="mt-3 h-11 rounded-xl"
                  >
                    {candidate.state === "saving" ? (
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                    ) : null}
                    {candidate.state === "saving"
                      ? "Saving to Question Bank..."
                      : candidate.state === "error"
                        ? "Try saving again"
                        : "Save to Question Bank"}
                  </Button>
                )}
              </li>
              ))}
          </ul>
        </div>
      ) : null}
    </>
  );

  if (!onHide) {
    return (
      <section aria-labelledby="ai-question-assistant-heading" className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 id="ai-question-assistant-heading" ref={assistantHeadingRef} tabIndex={-1} className="text-xl font-semibold">
          Draft with AI
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Nothing is added until you review a draft and choose to add it.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">{curriculum}</p>
        <div role="status" aria-live="polite" aria-label="AI question-generation availability"
        className="mt-3 text-sm leading-6">
          <p className="font-semibold text-foreground">AI Assistant — {availability}</p>
          <p className="text-xs text-muted-foreground">{AVAILABILITY_DETAIL[availability]}</p>
        </div>
        <div className="mt-4">{content}</div>
      </section>
    );
  }

  function dismissWorkspace() {
    if (topicGenerationControllerRef.current || documentGenerationControllerRef.current || regenerationControllersRef.current.size) {
      cancelGeneration();
    }
    setReplacement(null);
    setIsOpen(false);
    onHide?.();
  }

  const hasUnresolvedAddition = documentControlsDisabled;
  return (
    <>
      {!isOpen && hasUnresolvedAddition ? (
        <Button ref={resumeRef} type="button" variant="outline" onClick={() => setIsOpen(true)}>
          Resume AI assistant
        </Button>
      ) : null}
      <Dialog open={isOpen && workspaceVisible} onOpenChange={(open, details) => {
        if (open) return;
        if (details.reason === "outside-press") {
          details.cancel();
          return;
        }
        dismissWorkspace();
      }}>
        <DialogContent initialFocus={assistantHeadingRef}
          finalFocus={() => resumeRef.current ?? document.getElementById("assessment-add-question") ?? false}
          className="max-w-4xl [@container_dialog-viewport_(height_>=_15rem)]:overflow-hidden!">
          <DialogHeader className="flex-row items-start gap-3 border-b border-border pr-12 pb-3 sm:pr-14">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-selection text-primary">
              <Sparkles aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <DialogTitle id="ai-question-assistant-heading" ref={assistantHeadingRef} tabIndex={-1}>
                Generate questions
              </DialogTitle>
              <DialogDescription>{curriculum}</DialogDescription>
            </div>
          </DialogHeader>
          <DialogBody>{content}</DialogBody>
          <DialogFooter className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
            <div className="col-span-2 min-w-0 text-xs sm:col-span-1" role="status" aria-live="polite"
              aria-label="AI question-generation availability">
              <p className="font-semibold">{showConfiguration ? draftSummary : "Review drafts before adding"}</p>
              <p className="text-muted-foreground">AI Assistant — {availability}</p>
              <p className="text-muted-foreground">{AVAILABILITY_DETAIL[availability]}</p>
            </div>
            <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 sm:col-span-1">
              <Button type="button" variant="outline" aria-label="Hide AI assistant" onClick={dismissWorkspace}>
                {drafts.length || hasUnresolvedAddition ? "Return to assessment" : "Cancel"}
              </Button>
              {showConfiguration ? generateButton : addReviewedButton}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

interface DraftCardProps {
  onChangeQuestionData: (value: import("@/lib/assessments/types").TypedDocumentQuestion) => void;
  draft: DraftForm;
  source: AiQuestionDraftSource | null;
  pending: boolean;
  regenerating: boolean;
  disabled: boolean;
  error: string | null;
  canSubmit: boolean;
  reviewed: boolean;
  canReview: boolean;
  onReview: (checked: boolean) => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onDiscard: () => void;
  onRegenerate?: () => void;
  onAdd: () => void;
  onChangePrompt: (value: string) => void;
  onChangePoints: (value: number) => void;
  onChangeThinking: (value: ThinkingLevel | undefined) => void;
  onChangeChoiceText: (index: number, value: string) => void;
  onSelectCorrectChoice: (index: number) => void;
}

function DraftCard({
  onChangeQuestionData,
  draft,
  source,
  pending,
  regenerating,
  disabled,
  error,
  canSubmit,
  reviewed,
  canReview,
  onReview,
  onEdit,
  onCancelEdit,
  onDiscard,
  onRegenerate,
  onAdd,
  onChangePrompt,
  onChangePoints,
  onChangeThinking,
  onChangeChoiceText,
  onSelectCorrectChoice,
}: DraftCardProps) {
  // A rule-based fallback draft is generic template content the teacher has
  // not yet reviewed; it must not be addable straight from the read-only
  // preview. AI drafts keep the direct Add action, now also gated on
  // canSubmit for consistency with the editing-mode Add button.
  const requiresReviewBeforeAdd = source === "RULE_BASED";
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
      {draft.questionData ? <div className="mb-3 space-y-2">
        <p className="text-sm font-medium">{draft.questionData.question_type.replaceAll("_", " ")}</p>
        {draft.sourceQuote ? <blockquote className="border-l-2 pl-3 text-sm">Source evidence: {draft.sourceQuote}</blockquote> : null}
        <DocumentQuestionDraftFields value={draft.questionData}
          disabled={disabled || pending || regenerating || !draft.editing} onChange={onChangeQuestionData} />
        {draft.questionData.question_type === "ESSAY" ? <p className="text-sm">Teacher grading required. This is a grading rubric, not an AI score.</p> : null}
      </div> : null}
      <details className="mb-3 text-sm text-muted-foreground">
        <summary className="cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-ring">Thinking Level (optional)</summary>
        <label className="mt-2 block">Thinking Level
          <select value={draft.thinkingLevel ?? ""} disabled={disabled || pending || regenerating}
            onChange={(event) => onChangeThinking(normalizeThinkingLevel(event.target.value))} className={SELECT_CLASS}>
            <option value="">Not specified</option>
            {THINKING_LEVELS.map((level) => <option key={level} value={level}>{level.charAt(0).toUpperCase() + level.slice(1)}</option>)}
          </select>
        </label>
        <p className="mt-2">{draft.thinkingSuggested ? "AI-suggested guidance; adjust or clear it after review." : "Optional Teacher guidance; no AI classification is claimed."} This is not a verified classification or publishing requirement. Thinking Level is draft-only and is not saved to the assessment or Question Bank.</p>
      </details>
      <label className="mb-4 flex items-start gap-3 text-sm leading-6">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={`I reviewed this question for bulk addition: ${draft.prompt}`}
          checked={reviewed} disabled={disabled || regenerating || !canReview}
          onChange={(event) => onReview(event.target.checked)} />
        <span>I reviewed this question for bulk addition{requiresReviewBeforeAdd && !draft.reviewOpened ? " — use Review and edit first" : ""}.</span>
      </label>
      {error ? (
        <p
          role="alert"
          className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm leading-6 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}

      {draft.editing ? (
        <div className="space-y-4">
          <div>
            <Label htmlFor={`ai-draft-prompt-${draft.draftId}`}>Prompt</Label>
            <textarea
              id={`ai-draft-prompt-${draft.draftId}`}
              rows={2}
              maxLength={500}
              disabled={disabled || regenerating}
              value={draft.prompt}
              onChange={(event) => onChangePrompt(event.target.value)}
              className={TEXTAREA_CLASS}
            />
          </div>

          <div>
            <Label htmlFor={`ai-draft-points-${draft.draftId}`}>Points</Label>
            <Input
              id={`ai-draft-points-${draft.draftId}`}
              type="number"
              min={1}
              max={100}
              disabled={disabled || regenerating}
              value={draft.points}
              onChange={(event) => onChangePoints(Number(event.target.value))}
              className="mt-2 w-24"
            />
          </div>

          {!draft.questionData ? <fieldset>
            <legend className="text-sm font-medium text-foreground">
              Choices (select the correct answer)
            </legend>
            <div className="mt-2 space-y-2">
              {draft.choices.map((choice, index) => (
                <div key={index} className="flex items-center gap-3">
                  <input
                    type="radio"
                    name={`ai-draft-correct-${draft.draftId}`}
                    aria-label={`Choice ${index + 1} is correct`}
                    checked={choice.is_correct}
                    disabled={disabled || regenerating}
                    onChange={() => onSelectCorrectChoice(index)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <Input
                    aria-label={`Choice ${index + 1} text`}
                    maxLength={200}
                    disabled={disabled || regenerating}
                    value={choice.text}
                    onChange={(event) => onChangeChoiceText(index, event.target.value)}
                  />
                </div>
              ))}
            </div>
          </fieldset> : null}

          <ExplanationNote explanation={draft.explanation} />

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              size="lg"
              disabled={disabled || regenerating || !canSubmit}
              onClick={onAdd}
              className="h-11 rounded-xl px-4"
            >
              {pending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              Add to assessment
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={disabled || regenerating}
              onClick={onCancelEdit}
              className="h-11 rounded-xl border-slate-200 bg-white px-5 text-slate-700 hover:bg-slate-50 dark:border-input dark:bg-input/30 dark:text-foreground dark:hover:bg-input/50"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="break-words text-base font-semibold leading-6 text-foreground [overflow-wrap:anywhere]">{draft.prompt}</p>
          <p className="break-words text-xs font-medium leading-5 text-muted-foreground [overflow-wrap:anywhere]">
            {draft.points} point{draft.points === 1 ? "" : "s"} • {draft.skillName}
          </p>
          {!draft.questionData ? <ul aria-label="Answer choices" className="divide-y divide-border border-y border-border text-sm text-foreground">
            {draft.choices.map((choice, index) => (
              <li key={index} className="flex min-w-0 items-start gap-2 py-2.5 leading-6">
                {choice.is_correct ? (
                  <CircleCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <span aria-hidden="true" className="size-4 shrink-0" />
                )}
                <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                  {choice.text}
                  {choice.is_correct ? <span className="sr-only"> — Correct answer</span> : null}
                </span>
              </li>
            ))}
          </ul> : null}

          <ExplanationNote explanation={draft.explanation} />

          <div className="flex flex-wrap gap-3">
            {requiresReviewBeforeAdd ? (
              <Button
                type="button"
                size="lg"
                disabled={disabled || regenerating}
                onClick={onEdit}
                className="h-11 rounded-xl px-4"
              >
                Review and edit
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  size="lg"
                  disabled={disabled || regenerating || !canSubmit}
                  onClick={onAdd}
                  className="h-11 rounded-xl px-4"
                >
                  {pending ? (
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                  ) : null}
                  Add to assessment
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={disabled || regenerating}
                  onClick={onEdit}
                  className="h-11 rounded-xl border-sky-200 bg-white px-5 text-sky-900 hover:bg-sky-50 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
                >
                  Edit and add
                </Button>
              </>
            )}
            {onRegenerate ? (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={disabled || regenerating}
                onClick={onRegenerate}
                className="h-11 rounded-xl"
              >
                {regenerating ? (
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <RotateCw aria-hidden="true" className="size-4" />
                )}
                {regenerating ? "Regenerating..." : "Regenerate"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={disabled}
              onClick={onDiscard}
              className="h-11 rounded-xl border-red-200 bg-white px-5 text-red-800 hover:bg-red-50 dark:border-red-900/50 dark:bg-card dark:text-red-300 dark:hover:bg-red-950/40"
            >
              <Trash2 aria-hidden="true" className="size-4" />
              {onRegenerate ? "Remove" : "Discard"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ExplanationNote({ explanation }: { explanation: string }) {
  return (
    <div>
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Why this question? — draft rationale, not saved to the assessment.
      </h3>
      <p className="mt-1 break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{explanation}</p>
    </div>
  );
}
