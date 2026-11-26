"use client";

import { Check, CircleAlert, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { clearGradingDraft, readGradingDraft, writeGradingDraft } from "@/lib/assessments/teacher-grading-drafts";
import {
  requestConstructedGradingSuggestion,
  requestEssayGradingSuggestion,
  reviewPendingStudentAnswer,
} from "@/lib/assessments/client";
import type {
  ConstructedGradingSuggestion,
  EssayGradingSuggestion,
  EssayGradingSuggestionApiError,
  GradingDecision,
  PendingStudentAnswer,
  TeacherGradingInput,
  TeacherResultDetail,
} from "@/lib/assessments/types";

interface Confirmation {
  answerId: number;
  decision: GradingDecision;
  feedback?: string;
}

interface TeacherPendingGradingPanelProps {
  assessmentId: number;
  result: TeacherResultDetail;
  onResultChange: (result: TeacherResultDetail) => void;
  onReload: () => void;
  onUnsavedChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  recoveryTeacherId?: number;
  allowConstructedSuggestions?: boolean;
}

function responseLines(answer: PendingStudentAnswer): string[] {
  if (
    answer.question_type === "SHORT_ANSWER" ||
    answer.question_type === "ESSAY"
  ) {
    return [answer.text_response ?? ""];
  }
  return answer.enumeration_response ?? [];
}

interface EssayGradingFormProps {
  assessmentId: number;
  submissionId: number;
  answer: PendingStudentAnswer;
  isPending: boolean;
  onReload: () => void;
  onSubmit: (input: TeacherGradingInput) => void;
  onWorkChange: (answerId: number, dirty: boolean) => void;
  recoveryTeacherId?: number;
}

function suggestionErrorMessage(
  status: number,
  error: EssayGradingSuggestionApiError | null,
): string {
  if (error?.code === "essay_grading.ai_unavailable") return error.detail;
  if (error?.code === "essay_grading.ai_invalid_response") return error.detail;
  if (error?.code === "grading.invalid_transition") {
    return "This answer is no longer awaiting Teacher grading. Reload the result.";
  }
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Only the assessment owner can request a suggestion.";
  if (status === 404) return "This answer is no longer available for grading.";
  return "We could not generate an AI suggestion. Grade this Essay manually or try again.";
}

function EssayGradingForm({
  assessmentId,
  submissionId,
  answer,
  isPending,
  onReload,
  onSubmit,
  onWorkChange,
  recoveryTeacherId,
}: EssayGradingFormProps) {
  const scope = recoveryTeacherId ? { teacherId: recoveryTeacherId, assessmentId, submissionId } : null;
  const [recovered] = useState(() => scope ? readGradingDraft(scope, answer) : null);
  const [scores, setScores] = useState<Record<number, string>>(recovered?.scores ?? {});
  const [feedback, setFeedback] = useState(recovered?.feedback ?? "");
  const [storageFailed, setStorageFailed] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [suggestion, setSuggestion] = useState<EssayGradingSuggestion | null>(null);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [suggestionApplied, setSuggestionApplied] = useState(false);
  const suggestionControllerRef = useRef<AbortController | null>(null);

  function persist(nextScores: Record<number, string>, nextFeedback: string) {
    if (scope) setStorageFailed(!writeGradingDraft(scope, answer.id, { scores: nextScores, feedback: nextFeedback }));
  }

  useEffect(() => () => suggestionControllerRef.current?.abort(), []);
  const dirty = Object.values(scores).some((value) => value !== "") || feedback !== "" || isConfirming;
  useEffect(() => {
    onWorkChange(answer.id, dirty);
    return () => onWorkChange(answer.id, false);
  }, [answer.id, dirty, onWorkChange]);

  async function generateSuggestion() {
    if (suggestionControllerRef.current || isPending) return;
    const controller = new AbortController();
    suggestionControllerRef.current = controller;
    setIsSuggesting(true);
    setSuggestionError(null);
    setSuggestionApplied(false);
    try {
      const response = await requestEssayGradingSuggestion(
        assessmentId,
        submissionId,
        answer.id,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (response.ok) {
        setSuggestion(response.data);
      } else {
        setSuggestion(null);
        setSuggestionError(suggestionErrorMessage(response.status, response.error));
      }
    } catch {
      if (!controller.signal.aborted) {
        setSuggestion(null);
        setSuggestionError(suggestionErrorMessage(0, null));
      }
    } finally {
      if (!controller.signal.aborted) setIsSuggesting(false);
      if (suggestionControllerRef.current === controller) {
        suggestionControllerRef.current = null;
      }
    }
  }

  function applySuggestion() {
    if (!suggestion) return;
    const nextScores = Object.fromEntries(
        suggestion.criterion_suggestions.map((item) => [
          item.criterion_id,
          String(item.points_awarded),
        ]),
    );
    setScores(nextScores);
    setFeedback(suggestion.overall_feedback);
    persist(nextScores, suggestion.overall_feedback);
    setValidationError(null);
    setSuggestionApplied(true);
  }

  function buildInput(): TeacherGradingInput | null {
    const rubricScores = answer.rubric_criteria.map((criterion) => ({
      criterion_id: criterion.id,
      points_awarded: Number(scores[criterion.id]),
    }));
    const invalid = rubricScores.some((score, index) => {
      const criterion = answer.rubric_criteria[index];
      const rawValue = scores[criterion.id];
      return (
        rawValue === undefined ||
        rawValue.trim() === "" ||
        !/^\d+$/.test(rawValue) ||
        !Number.isSafeInteger(score.points_awarded) ||
        score.points_awarded < 0 ||
        score.points_awarded > criterion.max_points
      );
    });
    if (invalid) {
      setValidationError(
        "Enter a whole-number score from zero through the maximum for every criterion.",
      );
      return null;
    }
    setValidationError(null);
    return { rubric_scores: rubricScores, feedback };
  }

  const total = answer.rubric_criteria.reduce(
    (sum, criterion) => sum + (Number(scores[criterion.id]) || 0),
    0,
  );

  if (isConfirming) {
    return (
      <div
        className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40"
        role="group"
        aria-label={`Confirm rubric grading for ${answer.question_prompt}`}
      >
        <p className="text-sm font-medium text-foreground">
          Finalize this essay with {total} of {answer.question_points} points?
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          This finalizes the rubric scores and Teacher feedback.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11"
            disabled={isPending}
            onClick={() => {
              const input = buildInput();
              if (input) onSubmit(input);
            }}
          >
            Confirm final grade
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={isPending}
            onClick={() => setIsConfirming(false)}
          >
            Back to rubric
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4">
      {recovered ? <p role="status" className="mb-3 text-sm text-muted-foreground">Unsaved grading edits restored. Review them before confirming the final grade.</p> : null}
      {storageFailed ? <p role="status" className="mb-3 text-sm text-muted-foreground">Draft recovery is unavailable in this browser. Keep this page open until you save the grade.</p> : null}
      <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900/60 dark:bg-sky-950/20">
        <p className="text-sm font-semibold text-foreground">
          Optional AI grading suggestion
        </p>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          AI suggestions are advisory. You remain responsible for reviewing each
          criterion and explicitly confirming the final grade.
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-3 min-h-11"
          disabled={isPending || isSuggesting}
          onClick={() => void generateSuggestion()}
        >
          {isSuggesting ? "Generating suggestion…" : "Suggest with AI"}
        </Button>
        {isSuggesting ? (
          <p className="mt-2 text-sm text-muted-foreground" role="status">
            Generating an advisory rubric suggestion.
          </p>
        ) : null}
        {suggestionError ? (
          <div className="mt-3" role="alert">
            <p className="text-sm font-medium text-red-800 dark:text-red-200">
              {suggestionError}
            </p>
            {suggestionError.includes("Reload") ||
            suggestionError.includes("no longer") ? (
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
                disabled={isPending}
                onClick={onReload}
              >
                Reload result
              </Button>
            ) : null}
          </div>
        ) : null}
        {suggestion ? (
          <div
            className="mt-4"
            aria-label="AI grading suggestion"
            aria-live="polite"
          >
            <p className="text-sm font-semibold text-foreground">
              Suggested total: {suggestion.suggested_total} / {answer.question_points}
            </p>
            <ul className="mt-2 space-y-2">
              {suggestion.criterion_suggestions.map((item) => {
                const criterion = answer.rubric_criteria.find(
                  (candidate) => candidate.id === item.criterion_id,
                );
                return (
                  <li key={item.criterion_id} className="text-sm leading-6">
                    <span className="font-medium text-foreground">
                      {criterion?.title}: {item.points_awarded} / {criterion?.max_points}
                    </span>{" "}
                    <span className="text-muted-foreground">{item.justification}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">
              {suggestion.overall_feedback}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              Applying replaces the current rubric entries and feedback. You can
              edit every field before reviewing the final grade.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={isPending}
                onClick={applySuggestion}
              >
                Apply suggestions
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                disabled={isPending}
                onClick={() => {
                  setSuggestion(null);
                  setSuggestionApplied(false);
                }}
              >
                Ignore suggestion
              </Button>
            </div>
            {suggestionApplied ? (
              <p className="mt-2 text-sm text-muted-foreground" role="status">
                Suggestion applied. Review and edit the rubric before confirming.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <fieldset className="space-y-4">
        <legend className="mt-4 text-sm font-semibold text-foreground">
          Score each rubric criterion
        </legend>
        {answer.rubric_criteria.map((criterion) => (
          <div
            key={criterion.id}
            className="rounded-lg border border-border bg-muted/30 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">
                  {criterion.position}. {criterion.title}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                  {criterion.description}
                </p>
              </div>
              <label className="w-28 text-sm font-medium text-foreground">
                Score / {criterion.max_points}
                <input
                  type="number"
                  min={0}
                  max={criterion.max_points}
                  step={1}
                  inputMode="numeric"
                  value={scores[criterion.id] ?? ""}
                  disabled={isPending}
                  onChange={(event) => {
                    const nextScores = {
                      ...scores,
                      [criterion.id]: event.target.value,
                    };
                    setScores(nextScores);
                    persist(nextScores, feedback);
                    setValidationError(null);
                  }}
                  className="mt-2 h-11 w-full rounded-xl border border-input bg-background px-3 outline-none focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:opacity-70"
                />
              </label>
            </div>
          </div>
        ))}
      </fieldset>
      <label className="mt-4 block text-sm font-medium text-foreground">
        Teacher feedback
        <textarea
          value={feedback}
          maxLength={5000}
          disabled={isPending}
          onChange={(event) => {
            setFeedback(event.target.value);
            persist(scores, event.target.value);
          }}
          className="mt-2 min-h-28 w-full resize-y rounded-xl border border-input bg-background px-3 py-2.5 text-sm leading-6 outline-none focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:opacity-70"
        />
      </label>
      {validationError ? (
        <p className="mt-3 text-sm font-medium text-red-800 dark:text-red-200" role="alert">
          {validationError}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={isPending}
          onClick={() => {
            if (buildInput()) setIsConfirming(true);
          }}
        >
          Review final grade
        </Button>
        <p className="text-sm font-semibold text-muted-foreground">
          Current total: {total} / {answer.question_points}
        </p>
      </div>
    </div>
  );
}

function ConstructedSuggestionPanel({ assessmentId, submissionId, answer, disabled }: {
  assessmentId: number;
  submissionId: number;
  answer: PendingStudentAnswer;
  disabled: boolean;
}) {
  const active = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [suggestion, setSuggestion] = useState<ConstructedGradingSuggestion | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function suggest() {
    if (active.current || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setSuggestion(null);
    setError(null);
    const failure = "AI suggestion unavailable. You can still grade this answer manually.";
    try {
      const response = await requestConstructedGradingSuggestion(assessmentId, submissionId, answer.id, controller.signal);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setError(response.error?.code === "constructed_grading.ai_disabled"
          ? "AI suggestions are not enabled for these answers. You can still grade manually."
          : response.status === 409 ? "This answer is no longer awaiting review. Reload the result." : failure);
        return;
      }
      const data = response.data;
      const isEnum = answer.question_type === "ENUMERATION";
      const responseCount = isEnum ? (answer.enumeration_response?.length ?? 0) : 0;
      const groupCount = isEnum ? answer.accepted_answer_groups.length : 0;
      const responses = [...data.unmatched_response_indices, ...data.matches.map((item) => item.response_index)];
      const groups = [...data.unmatched_group_indices, ...data.matches.map((item) => item.group_index)];
      if ((data.suggested_score !== 0 && data.suggested_score !== answer.question_points)
        || responses.length !== responseCount || responses.some((i) => i >= responseCount)
        || groups.length !== groupCount || groups.some((i) => i >= groupCount)) {
        setError(failure);
        return;
      }
      setSuggestion(data);
    } catch {
      if (!controller.signal.aborted) setError(failure);
    } finally {
      if (active.current === controller) active.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900/60 dark:bg-sky-950/20">
      <p className="text-sm text-muted-foreground">Optional AI advice. Only your confirmed decision and feedback are saved.</p>
      <Button type="button" variant="outline" className="mt-2 min-h-11" disabled={pending || disabled} onClick={() => void suggest()}>
        Suggest score with AI
      </Button>
      {pending ? <p role="status" className="mt-2 text-sm text-muted-foreground">Generating an advisory suggestion.</p> : null}
      {error ? <p role="alert" className="mt-2 text-sm text-red-800 dark:text-red-200">{error}</p> : null}
      {suggestion ? <div aria-live="polite" className="mt-3 space-y-2 text-sm">
        <p className="font-semibold">Suggested score: {suggestion.suggested_score} / {answer.question_points} (not a grade)</p>
        <p className="whitespace-pre-wrap break-words"><strong>Reasoning:</strong> {suggestion.reasoning}</p>
        <p className="whitespace-pre-wrap break-words"><strong>Suggested feedback:</strong> {suggestion.feedback}</p>
        {answer.question_type === "ENUMERATION" ? (
          <ul className="list-disc space-y-1 pl-5">
            <li>Matched: {suggestion.matches.length ? suggestion.matches.map(({ response_index, group_index }) => `response ${response_index + 1} → accepted item ${group_index + 1}`).join("; ") : "None"}</li>
            <li>Unmatched response numbers: {suggestion.unmatched_response_indices.map((index) => index + 1).join(", ") || "None"}</li>
            <li>Missing accepted item numbers: {suggestion.unmatched_group_indices.map((index) => index + 1).join(", ") || "None"}</li>
          </ul>
        ) : null}
      </div> : null}
    </div>
  );
}

function reviewError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Only the assessment owner can review this answer.";
  }
  if (status === 404) {
    return "This answer is no longer available for review.";
  }
  if (status === 409) {
    return "This answer was already reviewed or its grading state changed. Reload the result.";
  }
  return "We could not save this grading decision. Please try again.";
}

export function TeacherPendingGradingPanel({
  assessmentId,
  result,
  onResultChange,
  onReload,
  onUnsavedChange,
  onBusyChange,
  recoveryTeacherId,
  allowConstructedSuggestions = false,
}: TeacherPendingGradingPanelProps) {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [pendingAnswerId, setPendingAnswerId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const [editedAnswers, setEditedAnswers] = useState<Set<number>>(() => new Set());
  const onWorkChange = useCallback((answerId: number, dirty: boolean) => {
    setEditedAnswers((current) => {
      if (current.has(answerId) === dirty) return current;
      const next = new Set(current);
      if (dirty) next.add(answerId);
      else next.delete(answerId);
      return next;
    });
  }, []);
  useEffect(() => {
    onUnsavedChange?.(editedAnswers.size > 0 || confirmation !== null);
  }, [editedAnswers, confirmation, onUnsavedChange]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function submitDecision(answerId: number, input: TeacherGradingInput) {
    if (controllerRef.current) return;

    const controller = new AbortController();
    controllerRef.current = controller;
    setPendingAnswerId(answerId);
    onBusyChange?.(true);
    setError(null);
    try {
      const response = await reviewPendingStudentAnswer(
        assessmentId,
        result.id,
        answerId,
        input,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (response.ok) {
        if (recoveryTeacherId && response.data.id === result.id &&
          response.data.assessment_id === assessmentId &&
          response.data.assignment_id === result.assignment_id &&
          !response.data.pending_answers.some((answer) => answer.id === answerId)) {
          clearGradingDraft({ teacherId: recoveryTeacherId, assessmentId, submissionId: result.id }, answerId);
        }
        setConfirmation(null);
        onResultChange(response.data);
      } else {
        setError(reviewError(response.status));
      }
    } catch {
      if (!controller.signal.aborted) setError(reviewError(0));
    } finally {
      if (!controller.signal.aborted) setPendingAnswerId(null);
      if (controllerRef.current === controller) controllerRef.current = null;
      if (!controller.signal.aborted) onBusyChange?.(false);
    }
  }

  return (
    <section
      aria-labelledby="pending-grading-heading"
      className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-5 sm:p-6 dark:border-amber-900/50 dark:bg-amber-950/20"
    >
      <div className="flex items-start gap-3">
        <CircleAlert
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-300"
        />
        <div>
          <h2
            id="pending-grading-heading"
            className="font-semibold text-foreground"
          >
            Teacher grading required
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Review each response. Short Answer and Enumeration use a binary
            decision; Essays use criterion-level rubric scores. The result
            remains unavailable to the student until every pending answer is
            graded.
          </p>
        </div>
      </div>

      {error ? (
        <div className="mt-4" role="alert">
          <p className="text-sm font-medium text-red-800 dark:text-red-200">
            {error}
          </p>
          {error.includes("Reload") || error.includes("no longer") ? (
            <Button
              type="button"
              variant="outline"
              className="mt-3 min-h-11"
              onClick={onReload}
              disabled={pendingAnswerId !== null}
            >
              Reload result
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-5 space-y-4">
        {result.pending_answers.map((answer) => {
          const selected = confirmation?.answerId === answer.id;
          const lines = responseLines(answer);
          return (
            <article
              key={answer.id}
              className="rounded-xl border border-border bg-card p-4 sm:p-5"
            >
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {answer.question_type === "SHORT_ANSWER"
                  ? "Short answer"
                  : answer.question_type === "ENUMERATION"
                    ? "Enumeration"
                    : "Essay"}{" "}
                · {answer.question_points}{" "}
                {answer.question_points === 1 ? "point" : "points"}
              </p>
              <h3 className="mt-2 font-semibold text-foreground">
                {answer.question_prompt}
              </h3>
              <div className="mt-3 rounded-lg bg-muted/60 px-4 py-3">
                {lines.length > 0 ? (
                  <ol
                    className={
                      answer.question_type === "ENUMERATION"
                        ? "list-decimal space-y-1 pl-5 text-sm text-foreground"
                        : "text-sm whitespace-pre-wrap text-foreground"
                    }
                  >
                    {lines.map((line, index) => (
                      <li
                        key={`${answer.id}-${index}`}
                        className={
                          answer.question_type === "SHORT_ANSWER" ||
                          answer.question_type === "ESSAY"
                            ? "list-none"
                            : undefined
                        }
                      >
                        {line || "Blank response"}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-muted-foreground">Blank response</p>
                )}
              </div>
              {answer.question_type !== "ESSAY" ? (
                <div className="mt-3 text-sm text-muted-foreground">
                  <p className="font-semibold text-foreground">
                    Configured accepted{" "}
                    {answer.question_type === "ENUMERATION"
                      ? "items"
                      : "answers"}
                  </p>
                  <ol className="mt-1 list-decimal space-y-1 pl-5">
                    {answer.accepted_answer_groups.map((group) => (
                      <li key={group.id}>
                        {group.alternatives
                          .map((alternative) => alternative.text)
                          .join(" or ")}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}

              {allowConstructedSuggestions && answer.question_type !== "ESSAY" ? (
                <ConstructedSuggestionPanel
                  key={`${assessmentId}:${result.id}:${answer.id}`}
                  assessmentId={assessmentId}
                  submissionId={result.id}
                  answer={answer}
                  disabled={pendingAnswerId !== null || selected}
                />
              ) : null}

              {answer.question_type === "ESSAY" ? (
                <EssayGradingForm
                  assessmentId={assessmentId}
                  submissionId={result.id}
                  answer={answer}
                  isPending={pendingAnswerId !== null}
                  onReload={onReload}
                  onSubmit={(input) => void submitDecision(answer.id, input)}
                  onWorkChange={onWorkChange}
                  recoveryTeacherId={recoveryTeacherId}
                />
              ) : selected ? (
                <div
                  className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40"
                  role="group"
                  aria-label={`Confirm grading for ${answer.question_prompt}`}
                >
                  <p className="text-sm font-medium text-foreground">
                    {confirmation.decision === "accept"
                      ? `Award all ${answer.question_points} points for this response?`
                      : "Award zero points for this response?"}
                  </p>
                  {allowConstructedSuggestions ? (
                    <label className="mt-3 block text-sm font-medium">
                      Teacher feedback (optional)
                      <textarea
                        className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2"
                        value={confirmation.feedback ?? ""}
                        maxLength={5000}
                        disabled={pendingAnswerId !== null}
                        onChange={(event) => setConfirmation({ ...confirmation, feedback: event.target.value })}
                      />
                    </label>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className="min-h-11"
                      disabled={pendingAnswerId !== null}
                      onClick={() =>
                        void submitDecision(answer.id, {
                          decision: confirmation.decision,
                          ...(confirmation.feedback ? { feedback: confirmation.feedback } : {}),
                        })
                      }
                    >
                      Confirm decision
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={pendingAnswerId !== null}
                      onClick={() => setConfirmation(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={pendingAnswerId !== null}
                    onClick={() =>
                      setConfirmation({ answerId: answer.id, decision: "accept" })
                    }
                  >
                    <Check aria-hidden="true" className="size-4" />
                    Accept as correct
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={pendingAnswerId !== null}
                    onClick={() =>
                      setConfirmation({ answerId: answer.id, decision: "reject" })
                    }
                  >
                    <X aria-hidden="true" className="size-4" />
                    Mark incorrect
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
