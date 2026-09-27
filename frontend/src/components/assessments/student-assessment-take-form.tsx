"use client";

import { CircleAlert, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  loadAssignedAssessmentResult,
  submitAssignedAssessment,
} from "@/lib/assessments/client";
import type {
  StudentAssessmentDetail,
  StudentDeliveryApiError,
  SubmissionResult,
} from "@/lib/assessments/types";

function submitError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assigned assessments are available only to students.";
  }
  if (status === 404) {
    return "This assessment is no longer available.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not submit your answers. Please try again.";
}

// Backend question ids are internal database keys. Map them to the visible
// backend-provided question positions, and silently drop any id this
// assessment doesn't recognize rather than showing a raw id or guessing.
function positionsForQuestionIds(
  questionIds: number[] | undefined,
  assessment: StudentAssessmentDetail,
): number[] {
  if (!questionIds || questionIds.length === 0) {
    return [];
  }
  const positionById = new Map(
    assessment.questions.map((question) => [question.id, question.position]),
  );
  const positions: number[] = [];
  for (const id of questionIds) {
    const position = positionById.get(id);
    if (position !== undefined) {
      positions.push(position);
    }
  }
  return positions.sort((a, b) => a - b);
}

function invalidatedAnswersMessage(positions: number[]): string {
  if (positions.length === 0) {
    return "This assessment changed, or one of your answers is no longer valid. Reopen the assessment and try again.";
  }
  if (positions.length === 1) {
    return `This assessment changed, or your answer to question ${positions[0]} is no longer valid. Reopen the assessment and try again.`;
  }
  return `This assessment changed, or your answers to questions ${positions.join(
    ", ",
  )} are no longer valid. Reopen the assessment and try again.`;
}

const REOPEN_ASSESSMENT_MESSAGE =
  "This assessment may have changed. Reopen it and try again.";

type SchedulingDenial = "deadline-passed" | "not-open";

const SCHEDULING_DENIAL_MESSAGES: Record<SchedulingDenial, string> = {
  "deadline-passed":
    "The deadline has passed. Your answers were not submitted.",
  "not-open":
    "This assessment is not available yet. Your answers were not submitted.",
};

interface StudentAssessmentTakeFormProps {
  assignmentId: number;
  assessment: StudentAssessmentDetail;
  onSubmitted: (result: SubmissionResult) => void;
}

export function StudentAssessmentTakeForm({
  assignmentId,
  assessment,
  onSubmitted,
}: StudentAssessmentTakeFormProps) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [incompleteQuestions, setIncompleteQuestions] = useState<
    number[] | null
  >(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [schedulingDenial, setSchedulingDenial] =
    useState<SchedulingDenial | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const pendingRef = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (
      (incompleteQuestions || failure || schedulingDenial) &&
      errorRef.current
    ) {
      errorRef.current.focus();
    }
  }, [incompleteQuestions, failure, schedulingDenial]);

  const answeredCount = Object.keys(answers).length;
  const totalQuestions = assessment.questions.length;
  const isComplete = answeredCount === totalQuestions;

  function handleAnswerChange(
    questionId: number,
    questionPosition: number,
    choiceId: number,
  ) {
    setAnswers((prev) => ({ ...prev, [questionId]: choiceId }));
    setFailure(null);
    setIncompleteQuestions((current) => {
      if (!current) {
        return current;
      }
      const next = current.filter((position) => position !== questionPosition);
      return next.length > 0 ? next : null;
    });
  }

  async function handleSubmitFailure(
    error: StudentDeliveryApiError | null,
    status: number,
    signal: AbortSignal,
  ) {
    if (status === 403 && error?.code === "assignment.deadline_passed") {
      setSchedulingDenial("deadline-passed");
      return;
    }

    if (status === 403 && error?.code === "assignment.not_open") {
      setSchedulingDenial("not-open");
      return;
    }

    if (error?.code === "submission.already_submitted") {
      const existing = await loadAssignedAssessmentResult(
        assignmentId,
        signal,
      );
      if (existing.ok) {
        onSubmitted(existing.data);
        return;
      }
      setFailure(submitError(existing.status));
      return;
    }

    if (error?.code === "answers.missing_questions") {
      const mappedPositions = positionsForQuestionIds(
        error.question_ids,
        assessment,
      );
      if (mappedPositions.length > 0) {
        setIncompleteQuestions(mappedPositions);
        return;
      }
      const localPositions = assessment.questions
        .filter((question) => answers[question.id] === undefined)
        .map((question) => question.position);
      if (localPositions.length > 0) {
        setIncompleteQuestions(localPositions);
        return;
      }
      setFailure(REOPEN_ASSESSMENT_MESSAGE);
      return;
    }

    if (
      error?.code === "answers.unknown_questions" ||
      error?.code === "answers.choice_question_mismatch"
    ) {
      setFailure(
        invalidatedAnswersMessage(
          positionsForQuestionIds(error.question_ids, assessment),
        ),
      );
      return;
    }

    if (
      error?.code === "answers.duplicate_questions" ||
      error?.code === "answers.malformed_entry"
    ) {
      setFailure(
        "We could not process your answers. Please retry, or reopen the assessment.",
      );
      return;
    }

    setFailure(submitError(status));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pendingRef.current || schedulingDenial !== null) {
      return;
    }

    const unanswered = assessment.questions
      .filter((question) => answers[question.id] === undefined)
      .map((question) => question.position);
    if (unanswered.length > 0) {
      setIncompleteQuestions(unanswered);
      return;
    }
    setIncompleteQuestions(null);
    setFailure(null);

    pendingRef.current = true;
    setIsSubmitting(true);
    const controller = new AbortController();
    try {
      const result = await submitAssignedAssessment(
        assignmentId,
        Object.entries(answers).map(([questionId, choiceId]) => ({
          question_id: Number(questionId),
          choice_id: choiceId,
        })),
        controller.signal,
      );
      if (result.ok) {
        onSubmitted(result.data);
        return;
      }
      await handleSubmitFailure(result.error, result.status, controller.signal);
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      setFailure(submitError(0));
    } finally {
      pendingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate>
      <dl className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <div>
          <dt className="sr-only">Questions</dt>
          <dd>
            {totalQuestions} {totalQuestions === 1 ? "question" : "questions"}
          </dd>
        </div>
        {assessment.duration_minutes !== null ? (
          <div>
            <dt className="sr-only">Duration</dt>
            <dd>
              Duration: {assessment.duration_minutes} {assessment.duration_minutes === 1 ? "minute" : "minutes"}
            </dd>
          </div>
        ) : null}
      </dl>
      <div
        role="status"
        aria-live="polite"
        className="mb-6 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200"
      >
        {answeredCount} of {totalQuestions} answered
      </div>

      <div className="space-y-6">
        {assessment.questions.map((question) => (
          <fieldset
            key={question.id}
            className="min-w-0 rounded-2xl border border-sky-100 bg-card p-5 sm:p-6 dark:border-sky-900/40"
          >
            <legend className="sr-only">
              Question {question.position}
            </legend>
            <div className="space-y-2 text-foreground">
              <p
                aria-hidden="true"
                className="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
              >
                Question {question.position}
              </p>
              <h2 className="break-words text-base leading-7 font-semibold">
                {question.prompt}
              </h2>
              <p className="text-sm text-muted-foreground">
                ({question.points} {question.points === 1 ? "point" : "points"})
              </p>
            </div>
            <div className="mt-5 space-y-2">
              {question.choices.map((choice) => {
                const isSelected = answers[question.id] === choice.id;
                return (
                  <label
                    key={choice.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                      isSelected
                        ? "border-sky-400 bg-sky-50 font-semibold text-sky-950 dark:border-sky-500/60 dark:bg-sky-950/30 dark:text-sky-100"
                        : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-input dark:bg-input/10 dark:text-foreground dark:hover:bg-input/30"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`question-${question.id}`}
                      value={choice.id}
                      checked={isSelected}
                      onChange={() =>
                        handleAnswerChange(
                          question.id,
                          question.position,
                          choice.id,
                        )
                      }
                      className="size-4 shrink-0 accent-sky-700"
                    />
                    <span className="min-w-0 break-words">{choice.text}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      {incompleteQuestions ? (
        <div
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950 outline-none dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <div className="flex items-start gap-3">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div>
              <h2 className="font-semibold">Answer every question</h2>
              <p className="mt-1 text-sm leading-6">
                Question{incompleteQuestions.length === 1 ? "" : "s"}{" "}
                {incompleteQuestions.join(", ")} still need
                {incompleteQuestions.length === 1 ? "s" : ""} an answer before
                you can submit.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {failure ? (
        <div
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900 outline-none dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <div className="flex items-start gap-3">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <p className="text-sm leading-6">{failure}</p>
          </div>
        </div>
      ) : null}

      {schedulingDenial ? (
        <div
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900 outline-none dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <div className="flex items-start gap-3">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div>
              <h2 className="font-semibold">Submission rejected</h2>
              <p className="mt-1 text-sm leading-6">
                {SCHEDULING_DENIAL_MESSAGES[schedulingDenial]}
              </p>
              <p className="mt-1 text-sm leading-6">
                Your selected answers remain on this page, but they have not
                been saved or submitted.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <Button
        type="submit"
        size="lg"
        disabled={!isComplete || isSubmitting || schedulingDenial !== null}
        className="mt-6 h-11 w-full rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white hover:bg-sky-800 sm:w-auto dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
      >
        {isSubmitting ? (
          <>
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            Submitting
          </>
        ) : schedulingDenial ? (
          "Submission unavailable"
        ) : (
          "Submit assessment"
        )}
      </Button>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Once submitted, your answers cannot be changed.
      </p>
    </form>
  );
}
