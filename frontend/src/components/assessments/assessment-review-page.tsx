"use client";

import Link from "next/link";
import { ArrowLeft, CheckCircle2, CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { useAuth } from "@/components/auth/use-auth";
import { OperationalPage } from "@/components/workspace/operational-page";
import { AssessmentStatusBadge } from "@/components/assessments/assessment-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  loadAssessment,
  parseAssessmentRouteId,
} from "@/lib/assessments/client";
import type { AssessmentDetail, QuestionRecord, QuestionType } from "@/lib/assessments/types";

type ReviewState =
  | { kind: "loading" }
  | { kind: "loaded"; assessment: AssessmentDetail }
  | { kind: "error"; message: string; retryable?: boolean };

const LOADING_STATE: ReviewState = { kind: "loading" };

const INVALID_ROUTE_STATE: ReviewState = {
  kind: "error",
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

export function AssessmentReviewPage({ assessmentId: rawAssessmentId }: { assessmentId: string }) {
  const assessmentId = parseAssessmentRouteId(rawAssessmentId);
  const { status, user, isLoggingOut } = useAuth();

  if (assessmentId === null) return <ReviewLayout state={INVALID_ROUTE_STATE} />;
  if (status === "loading") return <ReviewLayout state={LOADING_STATE} />;
  if (status !== "authenticated" || !user || isLoggingOut) {
    return <ReviewLayout state={{ kind: "error", message: reviewLoadError(401) }} />;
  }
  if (user.role !== "TEACHER" && user.role !== "ADMIN") {
    return <ReviewLayout state={{ kind: "error", message: reviewLoadError(403) }} />;
  }

  return (
    <AssessmentReviewRequest
      key={`${user.role}:${user.id}:${assessmentId}`}
      assessmentId={assessmentId}
      ownerId={user.id}
    />
  );
}

function AssessmentReviewRequest({ assessmentId, ownerId }: { assessmentId: number; ownerId: number }) {
  const [requestVersion, setRequestVersion] = useState(0);
  const [state, setState] = useState<ReviewState>(LOADING_STATE);

  useEffect(() => {
    const controller = new AbortController();

    void loadAssessment(assessmentId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!result.ok) {
          setState({ kind: "error", message: reviewLoadError(result.status), retryable: true });
          return;
        }
        if (result.data.id !== assessmentId || result.data.created_by !== ownerId) {
          setState({ kind: "error", message: reviewLoadError(404), retryable: true });
          return;
        }
        setState({ kind: "loaded", assessment: result.data });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted || (reason instanceof DOMException && reason.name === "AbortError")) return;
        setState({ kind: "error", message: reviewLoadError(0), retryable: true });
      });

    return () => controller.abort();
  }, [assessmentId, ownerId, requestVersion]);

  return (
    <ReviewLayout
      state={state}
      onRetry={() => {
        setState(LOADING_STATE);
        setRequestVersion((value) => value + 1);
      }}
    />
  );
}

function ReviewLayout({ state, onRetry }: { state: ReviewState; onRetry?: () => void }) {
  const assessment = state.kind === "loaded" ? state.assessment : null;
  const subject = assessment?.curriculum_subject?.subject.name || assessment?.subject || "Not specified";
  const grade = assessment?.curriculum_subject?.grade_level.name || assessment?.grade_level || "Not specified";

  return (
    <OperationalPage
      headingId="assessment-review-heading"
      title={assessment?.title ?? "Assessment review"}
      description={assessment ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 pt-1 [overflow-wrap:anywhere]">
          <AssessmentStatusBadge status={assessment.status} />
          <span><span className="sr-only">Subject: </span>{subject}</span>
          <span><span className="sr-only">Grade: </span>{grade}</span>
        </div>
      ) : undefined}
      actions={
        <Link
          href="/workspace/assessments"
          className={buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" })}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to assessments
        </Link>
      }
    >
      {state.kind === "loading" ? (
        <p role="status" className="op-surface flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
          Loading assessment review.
        </p>
      ) : state.kind === "error" ? (
        <section role="alert" className="op-surface border-destructive/30 p-4">
          <div className="flex min-w-0 items-start gap-2">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div>
              <h2 className="font-semibold">Assessment unavailable</h2>
              <p className="mt-1 text-sm text-muted-foreground">{state.message}</p>
            </div>
          </div>
          {state.retryable && onRetry ? (
            <Button type="button" variant="outline" onClick={onRetry} className="mt-3 max-sm:min-h-touch">
              <RotateCw aria-hidden="true" className="size-4" />
              Try again
            </Button>
          ) : null}
        </section>
      ) : (
        <AssessmentReview assessment={state.assessment} />
      )}
    </OperationalPage>
  );
}

const QUESTION_LABELS: Record<QuestionType, string> = {
  MCQ: "Multiple choice",
  TRUE_FALSE: "True / False",
  SHORT_ANSWER: "Short Answer",
  ENUMERATION: "Enumeration",
  ESSAY: "Essay",
};

const ANSWER_REVIEW_LABELS = {
  IMMEDIATE: "After submission",
  AFTER_CLOSE: "After assessment closes",
  HIDDEN: "Hidden from students",
};

const reviewDateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function ReviewDate({ label, value }: { label: string; value: string }) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : (
    <Metadata label={label} value={<time dateTime={value}>{reviewDateFormat.format(date)}</time>} />
  );
}

function AssessmentReview({ assessment }: { assessment: AssessmentDetail }) {
  const questions = [...assessment.questions].sort(
    (left, right) => left.position - right.position,
  );
  const curriculum = assessment.curriculum_subject;

  return (
    <div data-assessment-review className="min-w-0 space-y-4">
      <section aria-labelledby="assessment-overview-heading" className="op-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 id="assessment-overview-heading" className="text-base font-semibold">
            Assessment overview
          </h2>
          <p role="note" className="text-sm text-muted-foreground">Read-only</p>
        </div>
        <dl className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-x-6 gap-y-3 p-4 text-sm">
          <Metadata label="Curriculum" value={curriculum?.framework.name ?? "Legacy assessment"} />
          <Metadata label="Duration" value={assessment.duration_minutes === null ? "Untimed" : `${assessment.duration_minutes} minutes`} />
          <Metadata label="Result release" value={releaseModeLabel(assessment)} />
          <Metadata label="Randomized delivery" value={assessment.randomize_delivery_order ? "On" : "Off"} />
          <Metadata label="Total points" value={assessment.total_points} />
          {assessment.answer_review_policy ? (
            <Metadata label="Student answer review" value={ANSWER_REVIEW_LABELS[assessment.answer_review_policy]} />
          ) : null}
          <ReviewDate label="Created" value={assessment.created_at} />
          <ReviewDate label="Updated" value={assessment.updated_at} />
          {assessment.results_released_at ? <ReviewDate label="Released" value={assessment.results_released_at} /> : null}
        </dl>
        <div className="grid gap-4 border-t border-border p-4 md:grid-cols-2">
          <ReviewText label="Description" value={assessment.description} />
          <ReviewText label="Instructions" value={assessment.instructions} />
        </div>
      </section>

      <section aria-labelledby="assessment-questions-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="assessment-questions-heading" className="text-base font-semibold text-foreground">
              Questions and answer key
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {questions.length} {questions.length === 1 ? "question" : "questions"}
            </p>
          </div>
        </div>

        {questions.length === 0 ? (
          <div className="op-surface op-feedback mt-3">
            <h3 className="font-semibold text-foreground">No questions saved</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              This assessment does not contain any questions.
            </p>
          </div>
        ) : (
          <ol className="op-surface mt-3 divide-y divide-border">
            {questions.map((question) => (
              <li key={question.id}>
                <article
                  aria-labelledby={`assessment-question-${question.id}`}
                  className="min-w-0 px-4 py-4 sm:px-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-semibold text-muted-foreground">
                          Question {question.position}
                        </p>
                        <Badge variant="outline">{QUESTION_LABELS[question.question_type]}</Badge>
                      </div>
                      <h3
                        id={`assessment-question-${question.id}`}
                        className="mt-2 whitespace-pre-wrap text-base font-semibold leading-6 text-foreground [overflow-wrap:anywhere]"
                      >
                        {question.prompt}
                      </h3>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-muted-foreground">
                      {question.points} {question.points === 1 ? "point" : "points"}
                    </p>
                  </div>

                  {question.skills.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-2" aria-label={`Skills for Question ${question.position}`}>
                      {question.skills.map((skill) => (
                        <Badge key={skill.id} variant="outline" className="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]">
                          {skill.name}
                        </Badge>
                      ))}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-muted-foreground">No skills linked.</p>
                    )}

                    <QuestionAnswers question={question} />

                    {question.explanation ? (
                      <div className="mt-3 border-t border-border pt-3">
                        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Explanation</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-foreground [overflow-wrap:anywhere]">
                          {question.explanation}
                        </p>
                      </div>
                    ) : null}
                  </article>
                </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

const ANSWER_LIST_CLASS = "mt-3 divide-y divide-border rounded-control border border-border";
const ANSWER_ROW_CLASS = "whitespace-pre-wrap px-3 py-2 text-sm leading-6 [overflow-wrap:anywhere]";

function QuestionAnswers({ question }: { question: QuestionRecord }) {
  if (question.question_type === "ESSAY") {
    if (question.rubric_criteria.length === 0) {
      return <p className="mt-3 text-sm text-muted-foreground">No scoring rubric saved.</p>;
    }
    return (
      <ol aria-label={`Scoring rubric for Question ${question.position}`} className={ANSWER_LIST_CLASS}>
        {question.rubric_criteria.map((criterion) => (
          <li key={criterion.id} className={ANSWER_ROW_CLASS}>
            <div className="flex flex-wrap justify-between gap-2 font-semibold">
              <span className="min-w-0">{criterion.position}. {criterion.title}</span>
              <span>{criterion.max_points} max {criterion.max_points === 1 ? "point" : "points"}</span>
            </div>
            <p className="mt-1 text-muted-foreground">{criterion.description}</p>
          </li>
        ))}
      </ol>
    );
  }

  if (question.question_type === "SHORT_ANSWER" || question.question_type === "ENUMERATION") {
    if (question.accepted_answer_groups.length === 0) {
      return <p className="mt-3 text-sm text-muted-foreground">No accepted answers saved.</p>;
    }
    return (
      <>
        {question.question_type === "ENUMERATION" ? (
          <p className="mt-3 text-sm text-muted-foreground">Answers can be given in any order.</p>
        ) : null}
        <ol aria-label={`Accepted answers for Question ${question.position}`} className={ANSWER_LIST_CLASS}>
          {question.accepted_answer_groups.map((group) => (
            <li key={group.id} className={ANSWER_ROW_CLASS}>
              <span className="font-semibold">
                {question.question_type === "ENUMERATION" ? `Expected item ${group.position}: ` : "Accepted answer: "}
              </span>
              {group.alternatives.map((alternative) => alternative.text).join(" or ")}
            </li>
          ))}
        </ol>
      </>
    );
  }

  if (question.choices.length === 0) {
    return <p className="mt-3 text-sm text-muted-foreground">No answer choices saved.</p>;
  }
  const choices = [...question.choices].sort((left, right) => left.position - right.position);
  return (
    <ol aria-label={`Answer choices for Question ${question.position}`} className={ANSWER_LIST_CLASS}>
      {choices.map((choice) => (
        <li
          key={choice.id}
          className={`flex min-w-0 items-start gap-2 ${ANSWER_ROW_CLASS} ${choice.is_correct ? "bg-selection text-selection-foreground" : ""}`}
        >
          <span className="shrink-0 font-semibold">{choice.position}.</span>
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4">
            <span className="min-w-0">{choice.text}</span>
            {choice.is_correct ? (
              <span className="inline-flex items-center gap-2 text-xs font-semibold">
                <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
                Correct answer
              </span>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Metadata({ label, value }: { label: string; value: ReactNode }) {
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
