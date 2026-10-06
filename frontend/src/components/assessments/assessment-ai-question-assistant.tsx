"use client";

import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  RotateCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SkillRecord } from "@/lib/academics/types";
import type { SkillLoadState } from "@/components/assessments/assessment-question-editor";
import {
  approveAiQuestionDraft,
  generateAiQuestionDrafts,
} from "@/lib/assessments/client";
import { saveQuestionToBank } from "@/lib/assessments/question-bank-client";
import {
  AI_QUESTION_DRAFT_COUNTS,
  AI_QUESTION_DRAFT_DIFFICULTIES,
  type AiQuestionDraft,
  type AiQuestionDraftApiError,
  type AiQuestionDraftChoice,
  type AiQuestionDraftCount,
  type AiQuestionDraftDifficulty,
  type AiQuestionDraftSource,
  type QuestionRecord,
} from "@/lib/assessments/types";

const SELECT_CLASS =
  "mt-2 h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none transition focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 dark:bg-input/30";

const TEXTAREA_CLASS =
  "mt-2 w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm text-foreground outline-none transition focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 dark:bg-input/30";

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

interface DraftForm {
  draftId: string;
  prompt: string;
  points: number;
  explanation: string;
  difficulty: AiQuestionDraftDifficulty;
  skillId: number;
  skillName: string;
  choices: AiQuestionDraftChoice[];
  editing: boolean;
}

function toDraftForm(draft: AiQuestionDraft): DraftForm {
  return {
    draftId: draft.draft_id,
    prompt: draft.prompt,
    points: draft.points,
    explanation: draft.explanation,
    difficulty: draft.difficulty,
    skillId: draft.skill.id,
    skillName: draft.skill.name,
    choices: draft.choices.map((choice) => ({ ...choice })),
    editing: false,
  };
}

function canSubmitDraft(draft: DraftForm): boolean {
  if (!draft.prompt.trim()) return false;
  if (!Number.isInteger(draft.points) || draft.points < 1 || draft.points > 100) {
    return false;
  }
  if (draft.choices.length !== 4) return false;
  if (draft.choices.some((choice) => !choice.text.trim())) return false;
  if (draft.choices.filter((choice) => choice.is_correct).length !== 1) return false;
  return true;
}

type PendingAction =
  | { kind: "generate" }
  | { kind: "add"; draftId: string }
  | { kind: "save-to-bank"; questionId: number };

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
  assessmentId: number;
  availableSkills: SkillRecord[];
  skillLoadState: SkillLoadState;
  skillLoadError: string | null;
  onRetrySkillLoad: () => void;
  curriculumContext: AssessmentCurriculumContext | null;
  onQuestionAdded: (question: QuestionRecord) => void;
}

export interface AssessmentCurriculumContext {
  frameworkCode: string;
  frameworkName: string;
  subjectName: string;
  gradeLevelName: string;
  isActive: boolean;
}

export function AssessmentAiQuestionAssistant({
  assessmentId,
  availableSkills,
  skillLoadState,
  skillLoadError,
  onRetrySkillLoad,
  curriculumContext,
  onQuestionAdded,
}: AssessmentAiQuestionAssistantProps) {
  const [topic, setTopic] = useState("");
  const [learnerLevel, setLearnerLevel] = useState("");
  const [skillId, setSkillId] = useState("");
  const [difficulty, setDifficulty] = useState<AiQuestionDraftDifficulty>("medium");
  const [count, setCount] = useState<AiQuestionDraftCount>(1);

  const [source, setSource] = useState<AiQuestionDraftSource | null>(null);
  const [drafts, setDrafts] = useState<DraftForm[]>([]);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});
  const [approvedQuestions, setApprovedQuestions] = useState<
    ApprovedQuestionBankSave[]
  >([]);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const mountedRef = useRef(true);
  const originalsRef = useRef<Map<string, DraftForm>>(new Map());
  const bankSavePendingRef = useRef(false);
  const bankSaveGenerationRef = useRef(0);
  const bankSaveControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      bankSaveGenerationRef.current += 1;
      bankSaveControllerRef.current?.abort();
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
  const selectedSkillId = skillId || defaultSkillId;

  const disabled = pendingAction !== null;
  const skillLoadBlocked =
    skillLoadState !== "loaded" || availableSkills.length === 0;
  const canGenerate =
    Boolean(topic.trim()) && Boolean(selectedSkillId) && !skillLoadBlocked;

  async function runGenerate() {
    if (pendingAction) return;
    const trimmedTopic = topic.trim();
    const parsedSkillId = Number(selectedSkillId);
    if (!trimmedTopic || !Number.isInteger(parsedSkillId) || parsedSkillId < 1) {
      return;
    }

    setPendingAction({ kind: "generate" });
    setGenerateError(null);
    const controller = new AbortController();
    try {
      const trimmedLevel = learnerLevel.trim();
      const result = await generateAiQuestionDrafts(
        assessmentId,
        {
          topic: trimmedTopic,
          ...(trimmedLevel ? { learner_level: trimmedLevel } : {}),
          skill_id: parsedSkillId,
          difficulty,
          count,
        },
        controller.signal,
      );
      if (!mountedRef.current) return;
      if (result.ok) {
        const forms = result.data.drafts.map(toDraftForm);
        originalsRef.current = new Map(forms.map((form) => [form.draftId, form]));
        setSource(result.data.source);
        setDrafts(forms);
        setAddErrors({});
      } else {
        setGenerateError(aiDraftErrorMessage(result.status, result.error));
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (mountedRef.current) {
        setGenerateError(aiDraftErrorMessage(0, null));
      }
    } finally {
      if (mountedRef.current) {
        setPendingAction(null);
      }
    }
  }

  async function handleAdd(draftId: string) {
    if (pendingAction) return;
    const draft = drafts.find((item) => item.draftId === draftId);
    if (!draft) return;

    setPendingAction({ kind: "add", draftId });
    setAddErrors((prev) => {
      const next = { ...prev };
      delete next[draftId];
      return next;
    });
    const controller = new AbortController();
    try {
      const result = await approveAiQuestionDraft(
        assessmentId,
        {
          draft_id: draft.draftId,
          prompt: draft.prompt.trim(),
          points: draft.points,
          skill_id: draft.skillId,
          choices: draft.choices.map((choice) => ({
            text: choice.text.trim(),
            is_correct: choice.is_correct,
          })),
        },
        controller.signal,
      );
      if (!mountedRef.current) return;
      if (result.ok) {
        originalsRef.current.delete(draftId);
        setDrafts((prev) => prev.filter((item) => item.draftId !== draftId));
        setApprovedQuestions((prev) => [
          ...prev.filter((item) => item.question.id !== result.data.id),
          {
            assessmentId,
            question: result.data,
            difficulty: draft.difficulty,
            creationRequestId: globalThis.crypto.randomUUID(),
            state: "ready",
            error: null,
          },
        ]);
        onQuestionAdded(result.data);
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
      if (mountedRef.current) {
        setAddErrors((prev) => ({
          ...prev,
          [draftId]: aiDraftErrorMessage(0, null),
        }));
      }
    } finally {
      if (mountedRef.current) {
        setPendingAction(null);
      }
    }
  }

  async function handleSaveToBank(questionId: number) {
    if (bankSavePendingRef.current || pendingAction) return;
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
    if (pendingAction) return;
    originalsRef.current.delete(draftId);
    setDrafts((prev) => prev.filter((item) => item.draftId !== draftId));
    setAddErrors((prev) => {
      const next = { ...prev };
      delete next[draftId];
      return next;
    });
  }

  function updateDraft(draftId: string, patch: Partial<DraftForm>) {
    setDrafts((prev) =>
      prev.map((item) => (item.draftId === draftId ? { ...item, ...patch } : item)),
    );
  }

  function updateChoiceText(draftId: string, index: number, text: string) {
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

  return (
    <section
      aria-labelledby="ai-question-assistant-heading"
      className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none"
    >
      <h2
        id="ai-question-assistant-heading"
        className="flex items-center gap-2 text-xl font-semibold text-foreground"
      >
        <Sparkles aria-hidden="true" className="size-5 text-sky-800 dark:text-sky-300" />
        Draft with AI
      </h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Generate reviewable question drafts for this assessment. Nothing is
        added until you review a draft and choose to add it.
      </p>

      {curriculumContext ? (
        <div className="mt-4 rounded-xl border border-sky-100 bg-sky-50/70 px-4 py-3 text-sm text-sky-950 dark:border-sky-900/40 dark:bg-sky-950/20 dark:text-sky-100">
          <p>
            AI drafts will align with {curriculumContext.frameworkCode} —{" "}
            {curriculumContext.gradeLevelName} — {curriculumContext.subjectName}.
          </p>
          {!curriculumContext.isActive ? (
            <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
              This inactive Curriculum Offering is retained; its configured context remains authoritative for generation.
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          This legacy assessment is not linked to a configured Curriculum Offering. AI Skills use the active global Skill list.
        </p>
      )}

      <form
        className="mt-5 grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void runGenerate();
        }}
      >
        <div className="sm:col-span-2">
          <Label htmlFor="ai-draft-topic">Topic</Label>
          <Input
            id="ai-draft-topic"
            value={topic}
            maxLength={200}
            disabled={disabled}
            onChange={(event) => setTopic(event.target.value)}
            placeholder="e.g. Enter the lesson topic or focus"
            className="mt-2"
          />
        </div>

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
                      : "No active Skills are configured for this Curriculum Offering."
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

        <div className="sm:col-span-2">
          <Button
            type="submit"
            size="lg"
            disabled={!canGenerate || disabled}
            className="h-11 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
          >
            {pendingAction?.kind === "generate" ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Sparkles aria-hidden="true" className="size-4" />
            )}
            {pendingAction?.kind === "generate" ? "Generating drafts..." : "Generate drafts"}
          </Button>
        </div>
      </form>

      {pendingAction?.kind === "generate" ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"
        >
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-sky-700 dark:text-sky-300" />
          Generating question drafts.
        </div>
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
            onClick={() => void runGenerate()}
            className="h-8 rounded-lg border-red-300 bg-white px-3 text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
          >
            <RotateCw aria-hidden="true" className="size-3.5" />
            Try again
          </Button>
        </div>
      ) : null}

      {source !== null && drafts.length > 0 ? (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={
              source === "GEMINI"
                ? "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200"
                : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
            }
          >
            {source === "GEMINI" ? "Gemini" : "Rule-based template fallback"}
          </Badge>
          {source === "RULE_BASED" ? (
            <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
              Template fallback — review carefully before adding.
            </span>
          ) : null}
        </div>
      ) : null}

      {drafts.length > 0 ? (
        <ul className="mt-4 space-y-4">
          {drafts.map((draft) => (
            <li key={draft.draftId}>
              <DraftCard
                draft={draft}
                source={source}
                pending={
                  pendingAction?.kind === "add" && pendingAction.draftId === draft.draftId
                }
                disabled={disabled}
                error={addErrors[draft.draftId] ?? null}
                canSubmit={canSubmitDraft(draft)}
                onEdit={() => updateDraft(draft.draftId, { editing: true })}
                onCancelEdit={() => cancelEditing(draft.draftId)}
                onDiscard={() => handleDiscard(draft.draftId)}
                onAdd={() => void handleAdd(draft.draftId)}
                onChangePrompt={(value) => updateDraft(draft.draftId, { prompt: value })}
                onChangePoints={(value) => updateDraft(draft.draftId, { points: value })}
                onChangeChoiceText={(index, value) =>
                  updateChoiceText(draft.draftId, index, value)
                }
                onSelectCorrectChoice={(index) => setCorrectChoice(draft.draftId, index)}
              />
            </li>
          ))}
        </ul>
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
                className="rounded-xl border border-border bg-muted/40 p-4"
              >
                <p className="text-sm leading-6 text-foreground">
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
                {candidate.state === "saved" ? (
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
    </section>
  );
}

interface DraftCardProps {
  draft: DraftForm;
  source: AiQuestionDraftSource | null;
  pending: boolean;
  disabled: boolean;
  error: string | null;
  canSubmit: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
  onDiscard: () => void;
  onAdd: () => void;
  onChangePrompt: (value: string) => void;
  onChangePoints: (value: number) => void;
  onChangeChoiceText: (index: number, value: string) => void;
  onSelectCorrectChoice: (index: number) => void;
}

function DraftCard({
  draft,
  source,
  pending,
  disabled,
  error,
  canSubmit,
  onEdit,
  onCancelEdit,
  onDiscard,
  onAdd,
  onChangePrompt,
  onChangePoints,
  onChangeChoiceText,
  onSelectCorrectChoice,
}: DraftCardProps) {
  // A rule-based fallback draft is generic template content the teacher has
  // not yet reviewed; it must not be addable straight from the read-only
  // preview. Gemini drafts keep the direct Add action, now also gated on
  // canSubmit for consistency with the editing-mode Add button.
  const requiresReviewBeforeAdd = source === "RULE_BASED";
  return (
    <div className="rounded-xl border border-border bg-muted/40 p-4">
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
              disabled={disabled}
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
              disabled={disabled}
              value={draft.points}
              onChange={(event) => onChangePoints(Number(event.target.value))}
              className="mt-2 w-24"
            />
          </div>

          <fieldset>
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
                    disabled={disabled}
                    onChange={() => onSelectCorrectChoice(index)}
                    className="size-4 shrink-0 accent-sky-800"
                  />
                  <Input
                    aria-label={`Choice ${index + 1} text`}
                    maxLength={200}
                    disabled={disabled}
                    value={choice.text}
                    onChange={(event) => onChangeChoiceText(index, event.target.value)}
                  />
                </div>
              ))}
            </div>
          </fieldset>

          <ExplanationNote explanation={draft.explanation} />

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              size="lg"
              disabled={disabled || !canSubmit}
              onClick={onAdd}
              className="h-11 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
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
              disabled={disabled}
              onClick={onCancelEdit}
              className="h-11 rounded-xl border-slate-200 bg-white px-5 text-slate-700 hover:bg-slate-50 dark:border-input dark:bg-input/30 dark:text-foreground dark:hover:bg-input/50"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm leading-6 text-foreground">{draft.prompt}</p>
          <p className="text-xs font-medium text-muted-foreground">
            {draft.points} point{draft.points === 1 ? "" : "s"} • {draft.skillName}
          </p>
          <ul className="space-y-1 text-sm text-foreground">
            {draft.choices.map((choice, index) => (
              <li key={index} className="flex items-center gap-2">
                {choice.is_correct ? (
                  <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <span aria-hidden="true" className="size-4 shrink-0" />
                )}
                {choice.text}
              </li>
            ))}
          </ul>

          <ExplanationNote explanation={draft.explanation} />

          <div className="flex flex-wrap gap-3">
            {requiresReviewBeforeAdd ? (
              <Button
                type="button"
                size="lg"
                disabled={disabled}
                onClick={onEdit}
                className="h-11 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
              >
                Review and edit
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  size="lg"
                  disabled={disabled || !canSubmit}
                  onClick={onAdd}
                  className="h-11 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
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
                  disabled={disabled}
                  onClick={onEdit}
                  className="h-11 rounded-xl border-sky-200 bg-white px-5 text-sky-900 hover:bg-sky-50 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
                >
                  Edit and add
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={disabled}
              onClick={onDiscard}
              className="h-11 rounded-xl border-red-200 bg-white px-5 text-red-800 hover:bg-red-50 dark:border-red-900/50 dark:bg-card dark:text-red-300 dark:hover:bg-red-950/40"
            >
              <Trash2 aria-hidden="true" className="size-4" />
              Discard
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
        AI rationale — not saved to the assessment
      </h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{explanation}</p>
    </div>
  );
}
