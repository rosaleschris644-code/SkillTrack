"use client";

import { Check, CircleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { reviewPendingStudentAnswer } from "@/lib/assessments/client";
import type {
  GradingDecision,
  PendingStudentAnswer,
  TeacherGradingInput,
  TeacherResultDetail,
} from "@/lib/assessments/types";

interface Confirmation {
  answerId: number;
  decision: GradingDecision;
}

interface TeacherPendingGradingPanelProps {
  assessmentId: number;
  result: TeacherResultDetail;
  onResultChange: (result: TeacherResultDetail) => void;
  onReload: () => void;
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
  answer: PendingStudentAnswer;
  isPending: boolean;
  onSubmit: (input: TeacherGradingInput) => void;
}

function EssayGradingForm({
  answer,
  isPending,
  onSubmit,
}: EssayGradingFormProps) {
  const [scores, setScores] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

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
      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-foreground">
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
                    setScores((current) => ({
                      ...current,
                      [criterion.id]: event.target.value,
                    }));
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
          onChange={(event) => setFeedback(event.target.value)}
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
}: TeacherPendingGradingPanelProps) {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [pendingAnswerId, setPendingAnswerId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function submitDecision(answerId: number, input: TeacherGradingInput) {
    if (pendingAnswerId !== null) return;

    const controller = new AbortController();
    controllerRef.current = controller;
    setPendingAnswerId(answerId);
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

              {answer.question_type === "ESSAY" ? (
                <EssayGradingForm
                  answer={answer}
                  isPending={pendingAnswerId !== null}
                  onSubmit={(input) => void submitDecision(answer.id, input)}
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
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className="min-h-11"
                      disabled={pendingAnswerId !== null}
                      onClick={() =>
                        void submitDecision(answer.id, {
                          decision: confirmation.decision,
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
