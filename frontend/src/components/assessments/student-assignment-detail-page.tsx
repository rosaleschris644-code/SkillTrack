"use client";

import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { StudentAssessmentResult } from "@/components/assessments/student-assessment-result";
import { StudentAssessmentTakeForm } from "@/components/assessments/student-assessment-take-form";
import { StudentRecommendationPanel } from "@/components/assessments/student-recommendation-panel";
import { Button } from "@/components/ui/button";
import {
  loadAssignedAssessmentDetail,
  loadAssignedAssessmentResult,
  parseAssessmentRouteId,
} from "@/lib/assessments/client";
import type {
  StudentAssessmentDetail,
  StudentDeliveryApiError,
  SubmissionResult,
} from "@/lib/assessments/types";

const NOT_SUBMITTED_CODE = "submission.not_found";

function deliveryError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assigned assessments are available only to students.";
  }
  if (status === 404) {
    return "This assessment is unavailable or was not assigned to you.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this assessment. Please try again.";
}

type SchedulingDenial = "not-open" | "deadline-passed";

function schedulingDenial(
  status: number,
  error: StudentDeliveryApiError | null,
): SchedulingDenial | null {
  if (status !== 403) return null;
  if (error?.code === "assignment.not_open") return "not-open";
  if (error?.code === "assignment.deadline_passed") {
    return "deadline-passed";
  }
  return null;
}

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "scheduling-denied"; reason: SchedulingDenial }
  | { kind: "take"; assessment: StudentAssessmentDetail }
  | {
      kind: "closed" | "unavailable-lifecycle";
      assessment: StudentAssessmentDetail;
    }
  | { kind: "result"; result: SubmissionResult };

interface StudentAssignmentDetailPageProps {
  assignmentId: string;
}

export function StudentAssignmentDetailPage({
  assignmentId: rawAssignmentId,
}: StudentAssignmentDetailPageProps) {
  const assignmentId = parseAssessmentRouteId(rawAssignmentId);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);

  useEffect(() => {
    if (!assignmentId) {
      return;
    }

    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void Promise.all([
      loadAssignedAssessmentResult(assignmentId, controller.signal),
      loadAssignedAssessmentDetail(assignmentId, controller.signal),
    ])
      .then(([resultOutcome, detailOutcome]) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }

        if (resultOutcome.ok) {
          setPhase({ kind: "result", result: resultOutcome.data });
          return;
        }

        if (resultOutcome.error?.code === NOT_SUBMITTED_CODE) {
          if (detailOutcome.ok) {
            if (detailOutcome.data.status === "PUBLISHED") {
              setPhase({ kind: "take", assessment: detailOutcome.data });
            } else if (detailOutcome.data.status === "CLOSED") {
              setPhase({ kind: "closed", assessment: detailOutcome.data });
            } else {
              setPhase({
                kind: "unavailable-lifecycle",
                assessment: detailOutcome.data,
              });
            }
          } else {
            const denial = schedulingDenial(
              detailOutcome.status,
              detailOutcome.error,
            );
            setPhase(
              denial
                ? { kind: "scheduling-denied", reason: denial }
                : {
                    kind: "error",
                    message: deliveryError(detailOutcome.status),
                  },
            );
          }
          return;
        }

        setPhase({
          kind: "error",
          message: deliveryError(resultOutcome.status),
        });
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError") ||
          generationRef.current !== generation
        ) {
          return;
        }
        setPhase({ kind: "error", message: deliveryError(0) });
      });

    return () => controller.abort();
  }, [assignmentId, requestVersion]);

  let content: React.ReactNode;
  if (!assignmentId) {
    content = (
      <section
        data-assignment-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Assessment unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This assessment is unavailable or was not assigned to you.
            </p>
          </div>
        </div>
        <Link
          href="/workspace/assigned"
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-950 outline-none transition hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
        >
          Back to assigned assessments
        </Link>
      </section>
    );
  } else if (phase.kind === "loading") {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-48 items-center justify-center rounded-2xl border border-sky-100 bg-card text-sm text-muted-foreground dark:border-sky-900/40"
      >
        <LoaderCircle
          aria-hidden="true"
          className="mr-2 size-5 animate-spin text-sky-700 dark:text-sky-300"
        />
        Loading assessment.
      </div>
    );
  } else if (phase.kind === "error" || phase.kind === "scheduling-denied") {
    const heading =
      phase.kind === "scheduling-denied"
        ? phase.reason === "not-open"
          ? "Not available yet"
          : "Deadline passed"
        : "Assessment unavailable";
    const message =
      phase.kind === "scheduling-denied"
        ? phase.reason === "not-open"
          ? "This assessment is not available yet. Try again after it opens."
          : "The deadline for this assessment has passed. You can no longer submit answers."
        : phase.message;
    content = (
      <section
        data-assignment-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">{heading}</h2>
            <p className="mt-1 text-sm leading-6">{message}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          {assignmentId ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => {
                setPhase({ kind: "loading" });
                setRequestVersion((value) => value + 1);
              }}
              className="h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
            >
              <RotateCw aria-hidden="true" className="size-4" />
              Try again
            </Button>
          ) : null}
          <Link
            href="/workspace/assigned"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-950 outline-none transition hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
          >
            Back to assigned assessments
          </Link>
        </div>
      </section>
    );
  } else if (phase.kind === "result") {
    content = (
      <>
        <StudentAssessmentResult result={phase.result} />
        <StudentRecommendationPanel assignmentId={assignmentId as number} />
      </>
    );
  } else if (phase.kind === "take") {
    content = (
      <StudentAssessmentTakeForm
        assignmentId={assignmentId as number}
        assessment={phase.assessment}
        onSubmitted={(result) => setPhase({ kind: "result", result })}
      />
    );
  } else {
    const isClosed = phase.kind === "closed";
    const isArchived = phase.assessment.status === "ARCHIVED";
    content = (
      <section
        data-assignment-lifecycle={phase.assessment.status}
        role="status"
        className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-slate-900 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">
              {isArchived ? "Assessment archived" : isClosed ? "Assessment closed" : "Assessment not available to take"}
            </h2>
            <p className="mt-1 text-sm leading-6">
              {isArchived
                ? "This assessment is archived and can no longer be started or submitted."
                : isClosed
                ? "This assessment is closed and can no longer be started or submitted."
                : "This assessment is not currently available to start or submit."}
            </p>
          </div>
        </div>
        <Link
          href="/workspace/assigned"
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 outline-none transition hover:bg-slate-100 dark:border-slate-700 dark:bg-card dark:text-slate-200 dark:hover:bg-slate-900"
        >
          Back to assigned assessments
        </Link>
      </section>
    );
  }

  const title =
    phase.kind === "take" ||
    phase.kind === "closed" ||
    phase.kind === "unavailable-lifecycle"
      ? phase.assessment.title
      : phase.kind === "result"
        ? phase.result.assessment_title
        : "Assigned assessment";

  return (
    <AssessmentPageShell
      eyebrow="Assigned assessment"
      title={title}
      description={
        phase.kind === "take"
          ? phase.assessment.instructions ||
            "Choose one answer per question, then submit."
          : phase.kind === "closed"
            ? "This assigned assessment is closed and no longer accepts submissions."
            : phase.kind === "unavailable-lifecycle"
              ? phase.assessment.status === "ARCHIVED"
                ? "This assigned assessment is archived and no longer available to take."
                : "This assigned assessment is not currently available to take."
          : "Complete the assessment your teacher assigned to you."
      }
      backHref="/workspace/assigned"
      backLabel="Back to assigned assessments"
    >
      {content}
    </AssessmentPageShell>
  );
}
