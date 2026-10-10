"use client";

import { CheckCircle2, CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { AssessmentStatusBadge } from "@/components/assessments/assessment-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  loadAssessment,
  parseAssessmentRouteId,
} from "@/lib/assessments/client";
import type { AssessmentDetail } from "@/lib/assessments/types";

type ReviewState =
  | { kind: "loading" }
  | { kind: "loaded"; assessmentId: number; assessment: AssessmentDetail }
  | { kind: "error"; assessmentId: number | null; message: string };

const LOADING_STATE: ReviewState = { kind: "loading" };

const INVALID_ROUTE_STATE: ReviewState = {
  kind: "error",
  assessmentId: null,
  message: "This assessment link is invalid.",
};

function reviewLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assessment review is available only to teachers and administrators.";
  }
  if (status === 404) {
    return "This assessment is unavailable or does not belong to you.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this assessment. Please try again.";
}

function releaseModeLabel(assessment: AssessmentDetail): string {
  if (assessment.result_release_mode === "IMMEDIATE") return "Immediate";
  return assessment.results_released_at
    ? "Manual — released"
    : "Manual — awaiting release";
}

export function AssessmentReviewPage({
  assessmentId: rawAssessmentId,
}: {
  assessmentId: string;
}) {
  const assessmentId = parseAssessmentRouteId(rawAssessmentId);
  const [requestVersion, setRequestVersion] = useState(0);
  const [state, setState] = useState<ReviewState>(LOADING_STATE);

  useEffect(() => {
    if (!assessmentId) return;

    const controller = new AbortController();
    void loadAssessment(assessmentId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState(
          result.ok
            ? { kind: "loaded", assessmentId, assessment: result.data }
            : {
                kind: "error",
                assessmentId,
                message: reviewLoadError(result.status),
              },
        );
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError")
        ) {
          return;
        }
        setState({
          kind: "error",
          assessmentId,
          message: reviewLoadError(0),
        });
      });

    return () => controller.abort();
  }, [assessmentId, requestVersion]);

  const visibleState = !assessmentId
    ? INVALID_ROUTE_STATE
    : state.kind === "loading" || state.assessmentId === assessmentId
      ? state
      : LOADING_STATE;
  const title =
    visibleState.kind === "loaded"
      ? visibleState.assessment.title
      : "Assessment review";

  return (
    <AssessmentPageShell
      eyebrow="Assessment review"
      title={title}
      description="Review the saved assessment content and answer key."
      backHref="/workspace/assessments"
      backLabel="Back to assessments"
    >
      {visibleState.kind === "loading" ? (
        <div
          role="status"
          aria-live="polite"
          className="flex min-h-48 items-center justify-center gap-3 rounded-2xl border border-sky-100 bg-card p-6 text-sm text-muted-foreground dark:border-sky-900/40"
        >
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
          Loading assessment review.
        </div>
      ) : visibleState.kind === "error" ? (
        <section
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <div className="flex items-start gap-3">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div>
              <h2 className="font-semibold">Assessment unavailable</h2>
              <p className="mt-1 text-sm leading-6">{visibleState.message}</p>
            </div>
          </div>
          {assessmentId ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setState(LOADING_STATE);
                setRequestVersion((value) => value + 1);
              }}
              className="mt-5 min-h-11 rounded-xl border-amber-300 bg-white text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
            >
              <RotateCw aria-hidden="true" className="size-4" />
              Try again
            </Button>
          ) : null}
        </section>
      ) : (
        <AssessmentReview assessment={visibleState.assessment} />
      )}
    </AssessmentPageShell>
  );
}

function AssessmentReview({ assessment }: { assessment: AssessmentDetail }) {
  const questions = [...assessment.questions].sort(
    (left, right) => left.position - right.position,
  );
  const curriculum = assessment.curriculum_subject;

  return (
    <div data-assessment-review className="min-w-0 space-y-6">
      <aside
        role="note"
        className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-100"
      >
        <strong>Read-only.</strong> This view shows saved content and the answer
        key. Changes cannot be made from this page.
      </aside>

      <section
        aria-labelledby="assessment-overview-heading"
        className="rounded-2xl border border-slate-200 bg-card p-5 sm:p-6 dark:border-slate-800"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="assessment-overview-heading" className="text-xl font-semibold text-foreground">
            Assessment overview
          </h2>
          <AssessmentStatusBadge status={assessment.status} />
        </div>
        <dl className="mt-5 grid min-w-0 gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Metadata label="Curriculum" value={curriculum?.framework.name ?? "Legacy assessment"} />
          <Metadata label="Subject" value={curriculum?.subject.name || assessment.subject || "Not specified"} />
          <Metadata label="Grade" value={curriculum?.grade_level.name || assessment.grade_level || "Not specified"} />
          <Metadata label="Duration" value={assessment.duration_minutes === null ? "Untimed" : `${assessment.duration_minutes} minutes`} />
          <Metadata label="Result release" value={releaseModeLabel(assessment)} />
          <Metadata label="Randomized delivery" value={assessment.randomize_delivery_order ? "On" : "Off"} />
          <Metadata label="Total points" value={`${assessment.total_points}`} />
        </dl>
        <div className="mt-6 grid gap-5 border-t border-slate-200 pt-5 md:grid-cols-2 dark:border-slate-800">
          <ReviewText label="Description" value={assessment.description} />
          <ReviewText label="Instructions" value={assessment.instructions} />
        </div>
      </section>

      <section aria-labelledby="assessment-questions-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="assessment-questions-heading" className="text-xl font-semibold text-foreground">
              Questions and answer key
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {questions.length} {questions.length === 1 ? "question" : "questions"}
            </p>
          </div>
        </div>

        {questions.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center dark:border-slate-700">
            <h3 className="font-semibold text-foreground">No questions saved</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              This assessment does not contain any questions.
            </p>
          </div>
        ) : (
          <ol className="mt-4 space-y-4">
            {questions.map((question) => {
              const choices = [...question.choices].sort(
                (left, right) => left.position - right.position,
              );
              return (
                <li key={question.id}>
                  <article
                    aria-labelledby={`assessment-question-${question.id}`}
                    className="min-w-0 rounded-2xl border border-slate-200 bg-card p-5 sm:p-6 dark:border-slate-800"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs font-semibold tracking-wide text-sky-800 uppercase dark:text-sky-300">
                            Question {question.position}
                          </p>
                          <Badge variant="outline">
                            {question.question_type === "TRUE_FALSE"
                              ? "True / False"
                              : question.question_type === "SHORT_ANSWER"
                                ? "Short Answer"
                                : question.question_type === "ENUMERATION"
                                  ? "Enumeration"
                                  : question.question_type === "ESSAY"
                                    ? "Essay"
                                  : "Multiple choice"}
                          </Badge>
                        </div>
                        <h3
                          id={`assessment-question-${question.id}`}
                          className="mt-2 break-words text-lg font-semibold leading-7 text-foreground [overflow-wrap:anywhere]"
                        >
                          {question.prompt}
                        </h3>
                      </div>
                      <p className="shrink-0 text-sm font-semibold text-muted-foreground">
                        {question.points} {question.points === 1 ? "point" : "points"}
                      </p>
                    </div>

                    {question.skills.length > 0 ? (
                      <div className="mt-4 flex flex-wrap gap-2" aria-label={`Skills for Question ${question.position}`}>
                        {question.skills.map((skill) => (
                          <Badge key={skill.id} variant="outline" className="max-w-full break-words">
                            {skill.name}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-4 text-sm text-muted-foreground">No skills linked.</p>
                    )}

                    {question.rubric_criteria.length > 0 ? (
                      <ol
                        aria-label={`Scoring rubric for Question ${question.position}`}
                        className="mt-5 space-y-2"
                      >
                        {question.rubric_criteria.map((criterion) => (
                          <li
                            key={criterion.id}
                            className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-100"
                          >
                            <div className="flex flex-wrap justify-between gap-2 font-semibold">
                              <span>
                                {criterion.position}. {criterion.title}
                              </span>
                              <span>{criterion.max_points} max</span>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap">
                              {criterion.description}
                            </p>
                          </li>
                        ))}
                      </ol>
                    ) : question.accepted_answer_groups.length > 0 ? (
                      <ol
                        aria-label={`Accepted answers for Question ${question.position}`}
                        className="mt-5 space-y-2"
                      >
                        {question.accepted_answer_groups.map((group) => (
                          <li
                            key={group.id}
                            className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
                          >
                            <span className="font-semibold">
                              {question.question_type === "ENUMERATION"
                                ? `Expected item ${group.position}: `
                                : "Accepted answer: "}
                            </span>
                            {group.alternatives
                              .map((alternative) => alternative.text)
                              .join(" or ")}
                          </li>
                        ))}
                      </ol>
                    ) : choices.length > 0 ? (
                      <ol
                        aria-label={`Answer choices for Question ${question.position}`}
                        className="mt-5 space-y-2"
                      >
                        {choices.map((choice) => (
                          <li
                            key={choice.id}
                            className={`flex min-w-0 items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-6 ${
                              choice.is_correct
                                ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
                                : "border-slate-200 bg-background text-foreground dark:border-slate-800"
                            }`}
                          >
                            <span className="shrink-0 font-semibold text-muted-foreground">
                              {choice.position}.
                            </span>
                            <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                              {choice.text}
                            </span>
                            {choice.is_correct ? (
                              <span className="flex shrink-0 items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 aria-hidden="true" className="size-4" />
                                Correct answer
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-5 text-sm text-muted-foreground">No answer choices saved.</p>
                    )}

                    {question.explanation ? (
                      <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
                        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Explanation</p>
                        <p className="mt-2 break-words text-sm leading-6 text-foreground [overflow-wrap:anywhere]">
                          {question.explanation}
                        </p>
                      </div>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

function Metadata({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-foreground [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

function ReviewText({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-foreground">{label}</h3>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
        {value || "Not provided."}
      </p>
    </div>
  );
}
