"use client";

import { Check, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { gradingRubricKey, matchesResultIdentity } from "@/lib/assessments/teacher-grading-result";
import { Button } from "@/components/ui/button";
import { clearGradingDraft, readGradingDraft, writeGradingDraft } from "@/lib/assessments/teacher-grading-drafts";
import {
  loadTeacherSubmissionResultDetail,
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
}

type TrackAdviceRequest = (controller: AbortController) => () => void;

interface TeacherPendingGradingPanelProps {
  assessmentId: number;
  result: TeacherResultDetail;
  onResultChange: (result: TeacherResultDetail, source: "save" | "check") => boolean | void;
  onResultUnavailable?: (status: number) => void;
  onRecoveryChange?: (unconfirmed: boolean) => void;
  mutationsAllowed?: boolean;
  hideReadOnlyGrading?: boolean;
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
  isConfirming: boolean;
  setIsConfirming: (value: boolean) => void;
  onCheckRequired: () => void;
  trackAdviceRequest: TrackAdviceRequest;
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
  isConfirming,
  setIsConfirming,
  onCheckRequired,
  trackAdviceRequest,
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
  const [suggestion, setSuggestion] = useState<EssayGradingSuggestion | null>(null);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [suggestionApplied, setSuggestionApplied] = useState(false);
  const suggestionControllerRef = useRef<AbortController | null>(null);

  function persist(nextScores: Record<number, string>, nextFeedback: string) {
    if (scope) setStorageFailed(!writeGradingDraft(scope, answer.id, { scores: nextScores, feedback: nextFeedback }, answer));
  }

  useLayoutEffect(() => () => {
    const controller = suggestionControllerRef.current;
    suggestionControllerRef.current = null;
    controller?.abort();
  }, []);
  const dirty = Object.values(scores).some((value) => value !== "") || feedback !== "" || isConfirming;
  useEffect(() => {
    onWorkChange(answer.id, dirty);
    return () => onWorkChange(answer.id, false);
  }, [answer.id, dirty, onWorkChange]);

  async function generateSuggestion() {
    if (suggestionControllerRef.current || isPending) return;
    const controller = new AbortController();
    suggestionControllerRef.current = controller;
    const untrack = trackAdviceRequest(controller);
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
        const data = response.data;
        const byId = new Map(data?.criterion_suggestions.map((item) => [item.criterion_id, item.points_awarded]));
        if (!data || data.criterion_suggestions.length !== answer.rubric_criteria.length ||
          !answer.rubric_criteria.every(({ id, max_points }) => {
            const score = byId.get(id);
            return score !== undefined && Number.isInteger(score) && score >= 0 && score <= max_points;
          }) || data.overall_feedback.length > 5000 ||
          [...byId.values()].reduce((sum, score) => sum + score, 0) !== data.suggested_total) {
          setSuggestion(null);
          setSuggestionError("The suggestion does not match this rubric. You can still grade manually.");
          return;
        }
        setSuggestion(data);
      } else {
        setSuggestion(null);
        if (response.status === 409) {
          onCheckRequired();
          return;
        }
        setSuggestionError(suggestionErrorMessage(response.status, response.error));
      }
    } catch {
      if (!controller.signal.aborted) {
        setSuggestion(null);
        setSuggestionError(suggestionErrorMessage(0, null));
      }
    } finally {
      untrack();
      if (suggestionControllerRef.current === controller) {
        suggestionControllerRef.current = null;
        setIsSuggesting(false);
      }
    }
  }

  function applySuggestion() {
    if (!suggestion || isPending) return;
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

  const validScores = answer.rubric_criteria.flatMap(({ id, max_points }) => {
    const raw = scores[id] ?? "";
    const points = Number(raw);
    return /^\d+$/.test(raw) && Number.isSafeInteger(points) && points <= max_points
      ? [{ criterion_id: id, points_awarded: points }]
      : [];
  });
  const total = validScores.reduce((sum, score) => sum + score.points_awarded, 0);

  function buildInput(): TeacherGradingInput | null {
    if (!answer.rubric_criteria.length || validScores.length !== answer.rubric_criteria.length) {
      setValidationError("Enter a whole-number score from zero through the maximum for every criterion.");
      return null;
    }
    setValidationError(null);
    return { rubric_scores: validScores, feedback };
  }

  if (isConfirming) {
    return (
      <div
        className="rounded-lg border border-border bg-muted/30 p-3"
        role="group"
        aria-label={`Confirm rubric grading for ${answer.question_prompt}`}
      >
        <p className="text-sm font-medium text-foreground">
          Finalize this essay with {total} of {answer.question_points} points?
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Review the rubric scores and feedback before saving.
        </p>
        <ul className="my-2 divide-y divide-border text-sm">
          {answer.rubric_criteria.map((criterion) => (
            <li key={criterion.id} className="flex justify-between gap-3 py-1">
              <span className="[overflow-wrap:anywhere]">{criterion.title}</span>
              <span className="shrink-0 tabular-nums">{scores[criterion.id]} / {criterion.max_points}</span>
            </li>
          ))}
        </ul>
        {feedback ? <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{feedback}</p> : null}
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
    <div className="min-w-0">
      {recovered ? <p role="status" className="mb-3 text-sm text-muted-foreground">Unsaved grading edits restored. Review them before confirming the final grade.</p> : null}
      {storageFailed ? <p role="status" className="mb-3 text-sm text-muted-foreground">Draft recovery is unavailable in this browser. Keep this page open until you save the grade.</p> : null}
      <fieldset className="divide-y divide-border">
        <legend className="mb-1 text-sm font-semibold text-foreground">
          Score each rubric criterion
        </legend>
        {answer.rubric_criteria.map((criterion) => (
          <div
            key={criterion.id}
            className="py-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">
                  {criterion.position}. {criterion.title}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {criterion.description}
                </p>
              </div>
              <label className="w-24 shrink-0 text-xs font-medium text-foreground">
                Score / {criterion.max_points}
                <input
                  aria-label={`Score / ${criterion.max_points} — ${criterion.title}`}
                  aria-invalid={Boolean(validationError) && !validScores.some((score) => score.criterion_id === criterion.id)}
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
                  className="mt-2 h-11 w-full rounded-xl border border-input bg-background px-3 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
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
          className="mt-2 min-h-20 w-full resize-y rounded-xl border border-input bg-background px-3 py-2.5 text-sm leading-6 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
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
          Draft total: {total} / {answer.question_points} · {validScores.length} of {answer.rubric_criteria.length} criteria valid
        </p>
      </div>
      <details className="mt-3 rounded-lg border border-border px-3 py-2">
        <summary className="cursor-pointer rounded text-sm font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">Optional AI grading suggestion</summary>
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
      </details>
    </div>
  );
}

function ConstructedSuggestionPanel({ assessmentId, submissionId, answer, disabled, onCheckRequired, trackAdviceRequest }: {
  assessmentId: number;
  submissionId: number;
  answer: PendingStudentAnswer;
  disabled: boolean;
  onCheckRequired: () => void;
  trackAdviceRequest: TrackAdviceRequest;
}) {
  const active = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [suggestion, setSuggestion] = useState<ConstructedGradingSuggestion | null>(null);
  const [error, setError] = useState<string | null>(null);
  useLayoutEffect(() => () => {
    const controller = active.current;
    active.current = null;
    controller?.abort();
  }, []);

  async function suggest() {
    if (active.current || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    const untrack = trackAdviceRequest(controller);
    setPending(true);
    setSuggestion(null);
    setError(null);
    const failure = "AI suggestion unavailable. You can still grade this answer manually.";
    try {
      const response = await requestConstructedGradingSuggestion(assessmentId, submissionId, answer.id, controller.signal);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (response.status === 409) {
          onCheckRequired();
          return;
        }
        setError(response.error?.code === "constructed_grading.ai_disabled"
          ? "AI suggestions are not enabled for these answers. You can still grade manually."
          : failure);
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
      untrack();
      if (active.current === controller) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <details className="mt-3 rounded-lg border border-border px-3 py-2">
      <summary className="cursor-pointer rounded text-sm font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">Optional AI advice</summary>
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
    </details>
  );
}

export function TeacherPendingGradingPanel(props: TeacherPendingGradingPanelProps) {
  const { result, recoveryTeacherId } = props;
  return <GradingWorkspace key={JSON.stringify([
    recoveryTeacherId, result.assessment_id, result.assignment_id, result.id, result.student_id, result.attempt_number,
  ])} {...props} />;
}

function GradingWorkspace({
  assessmentId, result, onResultChange, onResultUnavailable, onRecoveryChange,
  onUnsavedChange, onBusyChange, recoveryTeacherId,
  allowConstructedSuggestions = false, mutationsAllowed = true, hideReadOnlyGrading = false,
}: TeacherPendingGradingPanelProps) {
  const [confirmationId, setConfirmationId] = useState<number | null>(null);
  const [binaryConfirmation, setBinaryConfirmation] = useState<Confirmation | null>(null);
  const [binaryFeedback, setBinaryFeedback] = useState<Record<number, string>>({});
  const [operation, setOperation] = useState<"saving" | "checking" | null>(null);
  const [recoveryAnswerId, setRecoveryAnswerId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<number | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const adviceRequests = useRef(new Set<AbortController>());
  const cancelAdviceRequests = useCallback(() => {
    for (const request of adviceRequests.current) request.abort();
    adviceRequests.current.clear();
  }, []);
  useLayoutEffect(() => cancelAdviceRequests, [cancelAdviceRequests, result, mutationsAllowed]);

  function trackAdviceRequest(controller: AbortController) {
    const requests = adviceRequests.current;
    requests.add(controller);
    return () => { requests.delete(controller); };
  }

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
  const dirty = editedAnswers.size > 0 || confirmationId !== null || Object.values(binaryFeedback).some(Boolean);
  useEffect(() => { onUnsavedChange?.(dirty); }, [dirty, onUnsavedChange]);
  useEffect(() => () => controllerRef.current?.abort(), []);

  function requireCheck(answerId: number) {
    cancelAdviceRequests();
    setRecoveryAnswerId((current) => current ?? answerId);
    onRecoveryChange?.(true);
    setNotice(null);
  }

  async function runOperation(answerId: number, input?: TeacherGradingInput) {
    if (controllerRef.current || accessError !== null) return;
    if (input && (!mutationsAllowed || recoveryAnswerId !== null || confirmationId !== answerId ||
      !result.pending_answers.some((answer) => answer.id === answerId))) return;

    const controller = new AbortController();
    controllerRef.current = controller;
    cancelAdviceRequests();
    setOperation(input ? "saving" : "checking");
    setError(null);
    setNotice(null);
    onBusyChange?.(true);
    try {
      const response = input
        ? await reviewPendingStudentAnswer(assessmentId, result.id, answerId, input, controller.signal)
        : await loadTeacherSubmissionResultDetail(assessmentId, result.id, controller.signal);
      if (controller.signal.aborted) return;

      if (!response.ok) {
        if (!input && [401, 403, 404].includes(response.status)) {
          setAccessError(response.status);
          onRecoveryChange?.(false);
          onResultUnavailable?.(response.status);
        } else if (input && response.status === 400) {
          setError("The grading decision was rejected. Review the entered values before confirming again.");
        } else if (input) {
          requireCheck(answerId);
        } else {
          setError("The saved result could not be checked. Try checking again.");
        }
        return;
      }

      const updated = response.data;
      const compatible = updated && Array.isArray(updated.pending_answers) && matchesResultIdentity(result, updated);
      const stillPending = compatible && updated.pending_answers.some((answer) => answer.id === answerId);
      if (!compatible || (input && stillPending) || onResultChange(updated, input ? "save" : "check") === false) {
        if (input) requireCheck(answerId);
        else setError("The result could not be verified. Try checking again.");
        return;
      }

      if (recoveryTeacherId) {
        const scope = { teacherId: recoveryTeacherId, assessmentId, submissionId: result.id };
        for (const previous of result.pending_answers) {
          if (previous.question_type !== "ESSAY") continue;
          const current = updated.pending_answers.find((answer) => answer.id === previous.id);
          if (!current || gradingRubricKey(current) !== gradingRubricKey(previous) ||
            current.text_response !== previous.text_response) clearGradingDraft(scope, previous.id);
        }
      }
      setBinaryFeedback((current) => Object.fromEntries(Object.entries(current).filter(([id]) =>
        updated.pending_answers.some((answer) => String(answer.id) === id))));
      setConfirmationId(null);
      setBinaryConfirmation(null);
      setRecoveryAnswerId(null);
      onRecoveryChange?.(false);
      setNotice(input ? "Grading saved." : stillPending
        ? "The latest result still lists this answer as awaiting review. Review and confirm any new decision."
        : "This answer no longer requires review.");
    } catch {
      if (controller.signal.aborted) return;
      if (input) requireCheck(answerId);
      else setError("The saved result could not be checked. Try checking again.");
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      if (!controller.signal.aborted) {
        setOperation(null);
        onBusyChange?.(false);
      }
    }
  }

  if (accessError !== null) return <p role="alert">{accessError === 401
    ? "Your session has expired. Sign in again."
    : "This result is unavailable or you do not have access to it."}</p>;

  const blocked = !mutationsAllowed || operation !== null || recoveryAnswerId !== null;
  const hideGradingControls = hideReadOnlyGrading && !mutationsAllowed;

  const workspace = (
    <section aria-labelledby="pending-grading-heading" className="@container mt-4 min-w-0 rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-3 py-3 sm:px-4">
        <h2 id="pending-grading-heading" className="font-semibold">Answers awaiting review</h2>
        <p className="text-sm text-muted-foreground">{result.pending_answers.length} pending {result.pending_answers.length === 1 ? "answer" : "answers"}</p>
      </header>
      {operation === "saving" ? <p role="status" className="px-3 pt-3 text-sm">Saving grading decision…</p> : null}
      {recoveryAnswerId !== null ? (
        <div className="m-3 rounded-lg border border-border bg-muted/40 p-3">
          <p role="status" className="font-medium">Grading status needs confirmation</p>
          <p className="mt-1 text-sm text-muted-foreground">Check the current result before making another grading change.</p>
          {error ? <p role="alert" className="mt-1 text-sm">{error}</p> : null}
          <Button type="button" variant="outline" className="mt-2 min-h-11" disabled={operation !== null}
            onClick={() => void runOperation(recoveryAnswerId)}>
            {operation === "checking" ? "Checking saved result…" : "Check saved result"}
          </Button>
        </div>
      ) : error ? <p role="alert" className="p-3 text-sm">{error}</p>
        : notice ? <p role="status" className="px-3 pt-3 text-sm">{notice}</p> : null}

      <fieldset hidden={hideGradingControls} disabled={blocked} className="min-w-0 divide-y divide-border">
        {result.pending_answers.map((answer) => {
          const selected = confirmationId === answer.id;
          const otherConfirmation = confirmationId !== null && !selected;
          const essay = answer.question_type === "ESSAY";
          const enumeration = answer.question_type === "ENUMERATION";
          const lines = responseLines(answer);
          return (
            <article key={answer.id} className="min-w-0 p-3 sm:px-4">
              <p className="text-xs font-semibold text-muted-foreground">
                {essay ? "Essay" : enumeration ? "Enumeration" : "Short answer"} · {answer.question_points} {answer.question_points === 1 ? "point" : "points"}
              </p>
              <h3 className="mt-1 whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">{answer.question_prompt}</h3>
              <div className={essay
                ? "mt-2 grid min-w-0 items-start gap-3 @min-[700px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                : "mt-2 grid min-w-0 items-start gap-3 @min-[530px]:grid-cols-2"}>
                <div className="min-w-0 rounded-md bg-muted/50 px-3 py-2 text-sm [overflow-wrap:anywhere]">
                  <h4 className="mb-1 font-medium">{enumeration ? "Submitted items" : "Student response"}</h4>
                  {enumeration && lines.length ? (
                    <ol className="list-decimal space-y-1 pl-5">
                      {lines.map((line, index) => <li key={index} className="whitespace-pre-wrap">{line || "Blank response"}</li>)}
                    </ol>
                  ) : <p className="whitespace-pre-wrap">{lines[0] || "Blank response"}</p>}
                </div>
                {essay ? (
                  <EssayGradingForm key={JSON.stringify([gradingRubricKey(answer), answer.text_response])}
                    assessmentId={assessmentId} submissionId={result.id} answer={answer}
                    isPending={blocked || otherConfirmation}
                    isConfirming={selected}
                    setIsConfirming={(value) => setConfirmationId(value ? answer.id : null)}
                    onCheckRequired={() => requireCheck(answer.id)}
                    trackAdviceRequest={trackAdviceRequest}
                    onSubmit={(input) => void runOperation(answer.id, input)}
                    onWorkChange={onWorkChange} recoveryTeacherId={recoveryTeacherId}
                  />
                ) : (
                  <div className="min-w-0 rounded-md border border-border px-3 py-2 text-sm [overflow-wrap:anywhere]">
                    <h4 className="font-medium">Configured accepted {enumeration ? "item groups" : "alternatives"}</h4>
                    <ol className="mt-1 list-decimal space-y-1 pl-5 text-muted-foreground">
                      {answer.accepted_answer_groups.map((group) => (
                        <li key={group.id} className="whitespace-pre-wrap">{group.alternatives.map((alternative) => alternative.text).join(" or ")}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              {selected && binaryConfirmation?.answerId === answer.id ? (
                <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3" role="group" aria-label={`Confirm grading for ${answer.question_prompt}`}>
                  <p className="text-sm font-medium">{binaryConfirmation.decision === "accept"
                    ? `Accept as correct · Award ${answer.question_points} points`
                    : "Mark incorrect · Award 0 points"}</p>
                  {allowConstructedSuggestions ? (
                    <label className="mt-2 block text-sm font-medium">
                      Teacher feedback (optional)
                      <textarea className="mt-1 block w-full rounded-lg border border-input bg-background px-3 py-2"
                        value={binaryFeedback[answer.id] ?? ""} maxLength={5000}
                        onChange={(event) => {
                          const feedback = event.target.value;
                          setBinaryFeedback((current) => ({ ...current, [answer.id]: feedback }));
                        }}
                      />
                    </label>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button type="button" className="min-h-11" onClick={() => {
                      const feedback = binaryFeedback[answer.id];
                      void runOperation(answer.id, {
                        decision: binaryConfirmation.decision,
                        ...(allowConstructedSuggestions && feedback ? { feedback } : {}),
                      });
                    }}>Confirm decision</Button>
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => {
                      setConfirmationId(null);
                      setBinaryConfirmation(null);
                    }}>Cancel</Button>
                  </div>
                </div>
              ) : !essay ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" disabled={otherConfirmation}
                    onClick={() => { setBinaryConfirmation({ answerId: answer.id, decision: "accept" }); setConfirmationId(answer.id); }}>
                    <Check aria-hidden="true" className="size-4" />
                    Accept as correct <span aria-hidden="true" className="text-xs text-muted-foreground">· {answer.question_points} pts</span>
                  </Button>
                  <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" disabled={otherConfirmation}
                    onClick={() => { setBinaryConfirmation({ answerId: answer.id, decision: "reject" }); setConfirmationId(answer.id); }}>
                    <X aria-hidden="true" className="size-4" />
                    Mark incorrect <span aria-hidden="true" className="text-xs text-muted-foreground">· 0 pts</span>
                  </Button>
                </div>
              ) : null}
              {allowConstructedSuggestions && !essay ? (
                <ConstructedSuggestionPanel
                  key={JSON.stringify([answer.question_id, answer.accepted_answer_groups, lines, answer.question_points])}
                  assessmentId={assessmentId} submissionId={result.id} answer={answer}
                  disabled={blocked || confirmationId !== null}
                  onCheckRequired={() => requireCheck(answer.id)}
                  trackAdviceRequest={trackAdviceRequest}
                />
              ) : null}
            </article>
          );
        })}
      </fieldset>
    </section>
  );

  return hideReadOnlyGrading ? (
    <fieldset hidden={hideGradingControls && recoveryAnswerId === null && operation === null && notice === null} className="min-w-0">
      {workspace}
    </fieldset>
  ) : workspace;
}
