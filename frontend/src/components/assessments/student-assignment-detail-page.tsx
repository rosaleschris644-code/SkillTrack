"use client";

import { Archive, Clock, ArrowLeft, CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { StudentAssessmentResult } from "@/components/assessments/student-assessment-result";
import { StudentAssessmentTakeForm } from "@/components/assessments/student-assessment-take-form";
import { StudentRecommendationPanel } from "@/components/assessments/student-recommendation-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { OperationalPage } from "@/components/workspace/operational-page";
import {
  finalizeExpiredStudentAssessment,
  loadAssignedAssessmentDetail,
  loadAssignedAssessmentResult,
  loadAssignedAssessments,
  loadStudentAssessmentTiming,
  parseAssessmentRouteId,
  startStudentAssessment,
} from "@/lib/assessments/client";
import type {
  AssignmentTimerGateErrorCode,
  StudentAssessmentDetail,
  StudentAssessmentTiming,
  StudentAssignmentListItem,
  StudentDeliveryApiError,
  StudentSubmissionResponse,
  SubmissionResult,
} from "@/lib/assessments/types";

const NOT_SUBMITTED_CODE = "submission.not_found";
const RESULT_NOT_RELEASED_CODE = "result.not_released";
const RESULT_GRADING_PENDING_CODE = "result.grading_pending";

function deliveryError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Your account does not have permission to access this assessment.";
  if (status === 404) return "This assessment is unavailable or was not assigned to you.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load this assessment. Please try again.";
}

type SchedulingDenial = "not-open" | "deadline-passed";

function schedulingDenial(status: number, error: StudentDeliveryApiError | null): SchedulingDenial | null {
  if (status !== 403) return null;
  if (error?.code === "assignment.not_open") return "not-open";
  if (error?.code === "assignment.deadline_passed") return "deadline-passed";
  return null;
}

function formatLocalDateTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function formatRemaining(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function AssessmentCountdown({
  timing,
  onExpired,
}: {
  timing: StudentAssessmentTiming;
  onExpired: () => void;
}) {
  const remainingAtSnapshot = Math.max(0, Date.parse(timing.effective_cutoff as string) - Date.parse(timing.server_now));
  const [remaining, setRemaining] = useState(remainingAtSnapshot);
  const expiredRef = useRef(false);

  useEffect(() => {
    expiredRef.current = false;
    const initial = Math.max(0, Date.parse(timing.effective_cutoff as string) - Date.parse(timing.server_now));
    const monotonicSnapshot = performance.now();
    const update = () => {
      const nextRemaining = Math.max(0, initial - (performance.now() - monotonicSnapshot));
      setRemaining(nextRemaining);
      if (nextRemaining === 0 && !expiredRef.current) {
        expiredRef.current = true;
        onExpired();
      }
    };
    update();
    const interval = window.setInterval(update, 1_000);
    return () => window.clearInterval(interval);
  }, [onExpired, timing.effective_cutoff, timing.server_now]);

  const underOneMinute = remaining > 0 && remaining < 60_000;
  return (
    <div role="group" aria-label="Assessment timer" className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
      <span>Time remaining</span>
      <time dateTime={`PT${Math.ceil(remaining / 1000)}S`} aria-live="off" className={`font-mono text-base font-semibold tabular-nums ${underOneMinute ? "text-amber-800 dark:text-amber-200" : "text-foreground"}`}>
        {formatRemaining(remaining)}
      </time>
      <span role="status" aria-live="polite" className="sr-only">{remaining > 0 && remaining <= 600_000
        ? `${remaining <= 60_000 ? 1 : remaining <= 300_000 ? 5 : 10} minute${remaining <= 60_000 ? "" : "s"} or less remaining.` : ""}</span>
    </div>
  );
}

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "scheduling-denied"; reason: SchedulingDenial; metadata?: Pick<StudentAssignmentListItem, "assessment_title" | "available_from" | "due_at"> }
  | { kind: "finalizing-expired"; title: string }
  | { kind: "finalization-error"; title: string; message: string }
  | { kind: "pre-start"; timing: StudentAssessmentTiming; title: string }
  | { kind: "take"; assessment: StudentAssessmentDetail; timing: StudentAssessmentTiming | null }
  | { kind: "closed" | "unavailable-lifecycle"; assessment: StudentAssessmentDetail }
  | { kind: "result"; result: SubmissionResult }
  | { kind: "withheld-result"; title: string; gradingPending: boolean };

interface StudentAssignmentDetailPageProps { assignmentId: string; }

export function StudentAssignmentDetailPage({ assignmentId: rawAssignmentId }: StudentAssignmentDetailPageProps) {
  const assignmentId = parseAssessmentRouteId(rawAssignmentId);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [requestVersion, setRequestVersion] = useState(0);
  const [startPending, setStartPending] = useState(false);
  const [timingCheckFailed, setTimingCheckFailed] = useState(false);
  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  const startControllerRef = useRef<AbortController | null>(null);
  const focusTimingControllerRef = useRef<AbortController | null>(null);
  const focusTimingGenerationRef = useRef(0);
  const finalizationControllerRef = useRef<AbortController | null>(null);
  const finalizationPendingRef = useRef(false);

  const reload = useCallback(() => {
    focusTimingGenerationRef.current += 1;
    focusTimingControllerRef.current?.abort();
    focusTimingControllerRef.current = null;
    setTimingCheckFailed(false);
    setPhase({ kind: "loading" });
    setRequestVersion((value) => value + 1);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startControllerRef.current?.abort();
      focusTimingControllerRef.current?.abort();
      finalizationControllerRef.current?.abort();
    };
  }, []);

  const finalizeExpired = useCallback(async (title: string) => {
    if (!assignmentId || finalizationPendingRef.current) return;
    finalizationPendingRef.current = true;
    setPhase({ kind: "finalizing-expired", title });
    const controller = new AbortController();
    finalizationControllerRef.current = controller;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 15_000);
    try {
      const outcome = await finalizeExpiredStudentAssessment(
        assignmentId,
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        !mountedRef.current ||
        finalizationControllerRef.current !== controller
      ) return;
      if (outcome.ok) {
        if ("assessment_id" in outcome.data) {
          setPhase({ kind: "result", result: outcome.data });
        } else {
          setPhase({
            kind: "withheld-result",
            title,
            gradingPending: outcome.data.grading_pending,
          });
        }
        return;
      }
      if (
        outcome.status === 403 &&
        outcome.error?.code === "assignment.not_started"
      ) {
        reload();
        return;
      }
      const message =
        outcome.status === 401
          ? "Your session has expired. Sign in again."
          : outcome.status === 403
            ? "This assessment could not be finalized from its current state."
            : outcome.status === 404
              ? "This assessment is unavailable or was not assigned to you."
              : outcome.status === 409 && outcome.error?.code === "assignment.not_expired"
                ? "The server has not confirmed the cutoff yet. Try again in a moment."
                : outcome.status === 503
                  ? "SkillTrack is temporarily unavailable. Your saved answers have not been lost."
                  : "We could not finalize your saved answers. Please try again.";
      setPhase({ kind: "finalization-error", title, message });
    } catch (reason: unknown) {
      if (
        mountedRef.current &&
        finalizationControllerRef.current === controller &&
        (timedOut || !(reason instanceof DOMException && reason.name === "AbortError"))
      ) {
        setPhase({
          kind: "finalization-error",
          title,
          message: timedOut
            ? "Finalization is taking longer than expected. Your saved answers have not been lost."
            : "We could not finalize your saved answers. Please try again.",
        });
      }
    } finally {
      window.clearTimeout(timeout);
      if (finalizationControllerRef.current === controller) {
        finalizationControllerRef.current = null;
        finalizationPendingRef.current = false;
      }
    }
  }, [assignmentId, reload]);

  useEffect(() => {
    if (!assignmentId) return;
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const isCurrent = () => !controller.signal.aborted && generationRef.current === generation;

    const setDetailPhase = (detailOutcome: Awaited<ReturnType<typeof loadAssignedAssessmentDetail>>, timing: StudentAssessmentTiming | null, metadata?: Pick<StudentAssignmentListItem, "assessment_title" | "available_from" | "due_at">) => {
      if (!isCurrent()) return;
      if (!detailOutcome.ok) {
        const denial = schedulingDenial(detailOutcome.status, detailOutcome.error);
        if (denial) setPhase({ kind: "scheduling-denied", reason: denial, metadata });
        else if (detailOutcome.status === 403 && detailOutcome.error?.code === "assignment.expired") void finalizeExpired("Timed assessment");
        else if (detailOutcome.status === 403 && detailOutcome.error?.code === "assignment.not_started") reload();
        else setPhase({ kind: "error", message: deliveryError(detailOutcome.status) });
        return;
      }
      if (detailOutcome.data.status === "PUBLISHED") setPhase({ kind: "take", assessment: detailOutcome.data, timing });
      else if (detailOutcome.data.status === "CLOSED") setPhase({ kind: "closed", assessment: detailOutcome.data });
      else setPhase({ kind: "unavailable-lifecycle", assessment: detailOutcome.data });
    };

    void (async () => {
      const [resultOutcome, timingOutcome, listOutcome] = await Promise.all([
        loadAssignedAssessmentResult(assignmentId, controller.signal),
        loadStudentAssessmentTiming(assignmentId, controller.signal),
        loadAssignedAssessments(controller.signal),
      ]);
      if (!isCurrent()) return;
      const metadata = listOutcome.ok ? listOutcome.data.find((item) => item.id === assignmentId) : undefined;
      const title = metadata?.assessment_title ?? "Assigned assessment";
      const timingTitle = title === "Assigned assessment" ? "Timed assessment" : title;
      if (
        timingOutcome.ok &&
        timingOutcome.data.status === "EXPIRED" &&
        timingOutcome.data.started_at !== null
      ) {
        void finalizeExpired(timingTitle);
        return;
      }
      if (resultOutcome.ok) {
        setPhase({ kind: "result", result: resultOutcome.data });
        return;
      }
      if (
        resultOutcome.status === 409 &&
        (resultOutcome.error?.code === RESULT_NOT_RELEASED_CODE ||
          resultOutcome.error?.code === RESULT_GRADING_PENDING_CODE)
      ) {
        setPhase({
          kind: "withheld-result",
          title,
          gradingPending:
            resultOutcome.error.code === RESULT_GRADING_PENDING_CODE,
        });
        return;
      }
      if (resultOutcome.error?.code !== NOT_SUBMITTED_CODE) {
        setPhase({ kind: "error", message: deliveryError(resultOutcome.status) });
        return;
      }
      if (timingOutcome.ok) {
        const timing = timingOutcome.data;
        if (timing.availability_code === "assignment.not_open") { setPhase({ kind: "scheduling-denied", reason: "not-open", metadata: { assessment_title: title, available_from: timing.available_from, due_at: timing.due_at } }); return; }
        if (timing.availability_code === "assignment.deadline_passed") { setPhase({ kind: "scheduling-denied", reason: "deadline-passed", metadata: { assessment_title: title, available_from: timing.available_from, due_at: timing.due_at } }); return; }
        if (timing.status === "NOT_STARTED") { setPhase({ kind: "pre-start", timing, title: timing.pre_start?.title ?? timingTitle }); return; }
        if (timing.status === "SUBMITTED") { reload(); return; }
        const detailOutcome = await loadAssignedAssessmentDetail(assignmentId, controller.signal);
        setDetailPhase(detailOutcome, timing.status === "ACTIVE" ? timing : null, metadata);
        return;
      }
      // The timing API intentionally hides unsubmitted closed/archived records.
      if (timingOutcome.status === 404) {
        const detailOutcome = await loadAssignedAssessmentDetail(assignmentId, controller.signal);
        setDetailPhase(detailOutcome, null, metadata);
        return;
      }
      setPhase({ kind: "error", message: deliveryError(timingOutcome.status) });
    })().catch((reason: unknown) => {
      if (!isCurrent() || (reason instanceof DOMException && reason.name === "AbortError")) return;
      setPhase({ kind: "error", message: deliveryError(0) });
    });
    return () => controller.abort();
  }, [assignmentId, finalizeExpired, reload, requestVersion]);

  const revalidateActiveTiming = useCallback((title: string) => {
    if (!assignmentId) return;
    focusTimingControllerRef.current?.abort();
    const controller = new AbortController();
    focusTimingControllerRef.current = controller;
    const generation = focusTimingGenerationRef.current + 1;
    focusTimingGenerationRef.current = generation;

    void (async () => {
      try {
        const outcome = await loadStudentAssessmentTiming(assignmentId, controller.signal);
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          focusTimingGenerationRef.current !== generation
        ) {
          return;
        }
        if (!outcome.ok) {
          if (
            outcome.status === 408 ||
            outcome.status === 429 ||
            (outcome.status >= 500 && outcome.status < 600)
          ) {
            // Preserve the mounted form, its autosave, and the running countdown.
            setTimingCheckFailed(true);
          } else {
            setTimingCheckFailed(false);
            setPhase({ kind: "error", message: deliveryError(outcome.status) });
          }
          return;
        }
        setTimingCheckFailed(false);
        if (outcome.data.status === "SUBMITTED") {
          reload();
          return;
        }
        if (outcome.data.status === "EXPIRED") {
          void finalizeExpired(title);
          return;
        }
        setPhase((current) => {
          if (current.kind !== "take") return current;
          if (outcome.data.status === "ACTIVE") {
            return { ...current, timing: outcome.data };
          }
          if (outcome.data.status === "NOT_STARTED") {
            return {
              kind: "pre-start",
              timing: outcome.data,
              title: current.assessment.title,
            };
          }
          return { ...current, timing: null };
        });
      } catch {
        if (
          !controller.signal.aborted &&
          mountedRef.current &&
          focusTimingGenerationRef.current === generation
        ) {
          setTimingCheckFailed(true);
        }
      } finally {
        if (focusTimingControllerRef.current === controller) {
          focusTimingControllerRef.current = null;
        }
      }
    })();
  }, [assignmentId, finalizeExpired, reload]);

  const activeFocusTiming = phase.kind === "take" ? phase.timing : null;
  const activeFocusTitle = phase.kind === "take" ? phase.assessment.title : null;
  const reloadPreStartOnFocus = phase.kind === "pre-start" && !startPending;
  useEffect(() => {
    const onFocus = reloadPreStartOnFocus
      ? reload
      : activeFocusTiming && activeFocusTitle
        ? () => revalidateActiveTiming(activeFocusTitle)
        : null;
    if (!onFocus) return;
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      focusTimingGenerationRef.current += 1;
      focusTimingControllerRef.current?.abort();
      focusTimingControllerRef.current = null;
    };
  }, [activeFocusTiming, activeFocusTitle, reload, reloadPreStartOnFocus, revalidateActiveTiming]);

  async function handleStart() {
    if (!assignmentId || startPending || phase.kind !== "pre-start") return;
    const title = phase.title;
    setStartPending(true);
    const controller = new AbortController();
    startControllerRef.current = controller;
    try {
      const outcome = await startStudentAssessment(assignmentId, controller.signal);
      if (controller.signal.aborted || !mountedRef.current || startControllerRef.current !== controller) return;
      if (!outcome.ok) {
        if (outcome.status === 403 && outcome.error?.code === "assignment.not_open") setPhase({ kind: "scheduling-denied", reason: "not-open" });
        else if (outcome.status === 403 && outcome.error?.code === "assignment.deadline_passed") setPhase({ kind: "scheduling-denied", reason: "deadline-passed" });
        else if (outcome.status === 409 && outcome.error?.code === "submission.already_submitted") reload();
        else setPhase({ kind: "error", message: deliveryError(outcome.status) });
        return;
      }
      if (outcome.data.status === "EXPIRED") { void finalizeExpired(title); return; }
      if (outcome.data.status === "SUBMITTED" || outcome.data.status !== "ACTIVE") { reload(); return; }
      const detailOutcome = await loadAssignedAssessmentDetail(assignmentId, controller.signal);
      if (controller.signal.aborted || !mountedRef.current || startControllerRef.current !== controller) return;
      if (detailOutcome.ok && detailOutcome.data.status === "PUBLISHED") setPhase({ kind: "take", assessment: detailOutcome.data, timing: outcome.data });
      else reload();
    } catch (reason: unknown) {
      if (
        !controller.signal.aborted &&
        mountedRef.current &&
        !(reason instanceof DOMException && reason.name === "AbortError")
      ) {
        setPhase({ kind: "error", message: deliveryError(0) });
      }
    } finally {
      if (startControllerRef.current === controller) {
        startControllerRef.current = null;
        if (mountedRef.current) setStartPending(false);
      }
    }
  }

  const handleCountdownExpired = useCallback(() => {
    if (phase.kind === "take") void finalizeExpired(phase.assessment.title);
  }, [finalizeExpired, phase]);

  function handleTimerGate(code: AssignmentTimerGateErrorCode) {
    if (code === "assignment.expired") {
      void finalizeExpired(phase.kind === "take" ? phase.assessment.title : "Timed assessment");
    } else if (code === "assignment.not_started") reload();
    else setPhase({ kind: "scheduling-denied", reason: code === "assignment.not_open" ? "not-open" : "deadline-passed" });
  }

  if (assignmentId && phase.kind === "pre-start") {
    return <AssessmentPreparation title={phase.title} timing={phase.timing} pending={startPending} onStart={() => void handleStart()} />;
  }

  if (assignmentId && phase.kind === "take") {
    return <div data-assessment-active>
      <OperationalPage title={phase.assessment.title} headingId="active-assessment-title"
        description={<p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{phase.assessment.instructions || "Answer each question, then submit."}</p>}
        actions={<Link href="/workspace/assigned" className={buttonVariants({ variant: "outline" })}>
          <ArrowLeft aria-hidden="true" className="size-4" />Back to assigned assessments
        </Link>}>
    {timingCheckFailed ? (
      <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
        <p>We could not verify the assessment timing. Your timer is still running.</p>
        <Button type="button" variant="outline" onClick={() => revalidateActiveTiming(phase.assessment.title)}>
          Check timing again
        </Button>
      </div>
    ) : null}
        <StudentAssessmentTakeForm
          key={assignmentId}
          assignmentId={assignmentId}
          assessment={phase.assessment}
          countdown={phase.timing ? <AssessmentCountdown timing={phase.timing} onExpired={handleCountdownExpired} /> : null}
          onSubmitted={(result: StudentSubmissionResponse) => {
            if ("assessment_id" in result) setPhase({ kind: "result", result });
            else setPhase({ kind: "withheld-result", title: phase.assessment.title, gradingPending: result.grading_pending });
          }}
          onResultWithheld={(gradingPending = false) => setPhase({ kind: "withheld-result", title: phase.assessment.title, gradingPending })}
          onTimerGate={handleTimerGate}
        />
      </OperationalPage>
    </div>;
  }

  if (assignmentId && (phase.kind === "result" || phase.kind === "withheld-result")) {
    return (
      <div data-assessment-results>
        <OperationalPage
          headingId="student-result-title"
          title={phase.kind === "result" ? phase.result.assessment_title : phase.title}
          actions={
            <Link href="/workspace/assigned" className={buttonVariants({ variant: "outline" })}>
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to assigned assessments
            </Link>
          }
        >
          {phase.kind === "result" ? (
            <StudentAssessmentResult
              result={phase.result}
              recommendation={<StudentRecommendationPanel key={assignmentId} assignmentId={assignmentId} />}
            />
          ) : (
            <WithheldResultState gradingPending={phase.gradingPending} />
          )}
        </OperationalPage>
      </div>
    );
  }

  let content: React.ReactNode;
  let title = "Assigned assessment";
  let description: string | undefined;
  if (!assignmentId) {
    content = <UnavailableState message="This assessment is unavailable or was not assigned to you." />;
  } else if (phase.kind === "loading") {
    content = <LoadingState />;
  } else if (phase.kind === "error") {
    content = <UnavailableState message={phase.message} retry={reload} />;
  } else if (phase.kind === "scheduling-denied") {
    title = phase.metadata?.assessment_title ?? title;
    content = (
      <UnavailableState
        heading={phase.reason === "not-open" ? "Not available yet" : "Deadline passed"}
        message={phase.reason === "not-open"
          ? "This assessment is not available yet. Try again after it opens."
          : "The deadline for this assessment has passed. You can no longer submit answers."}
        retry={reload}
        scheduling={phase.reason}
        schedule={phase.metadata}
      />
    );
  } else if (phase.kind === "finalizing-expired" || phase.kind === "finalization-error") {
    title = phase.title;
    description = "This timed assessment has reached its cutoff.";
    content = phase.kind === "finalizing-expired"
      ? <FinalizingExpiredState />
      : <FinalizationErrorState message={phase.message} retry={() => void finalizeExpired(phase.title)} />;
  } else if (phase.kind === "closed" || phase.kind === "unavailable-lifecycle") {
    title = phase.assessment.title;
    const closed = phase.kind === "closed";
    const archived = phase.assessment.status === "ARCHIVED";
    content = (
      <section data-assignment-lifecycle={phase.assessment.status} role="status" className="op-surface p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-control bg-muted text-primary sm:size-11">
            {archived ? <Archive aria-hidden="true" className="size-5" /> : <CircleAlert aria-hidden="true" className="size-5" />}
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-foreground sm:text-[1.375rem]">
              {archived ? "Assessment archived" : closed ? "Assessment closed" : "Assessment not available to take"}
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {archived
                ? "This assessment is archived and can no longer be started or submitted."
                : closed
                  ? "This assessment is closed and no longer accepts submissions."
                  : "This assessment is not currently available to start or submit."}
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div data-assessment-support>
      <OperationalPage
        headingId="student-assessment-support-title"
        title={title}
        description={description}
        actions={
          <Link href="/workspace/assigned" className={buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" })}>
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to assigned assessments
          </Link>
        }
      >
        {content}
      </OperationalPage>
    </div>
  );
}

function AssessmentPreparation({ title, timing, pending, onStart }: {
  title: string;
  timing: StudentAssessmentTiming;
  pending: boolean;
  onStart: () => void;
}) {
  const summary = timing.pre_start;
  return (
    <OperationalPage headingId="assessment-preparation-heading" title={title}
      description="Start when you are ready. Your teacher set the time limit."
      actions={<Link href="/workspace/assigned" className={buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" })}>
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to assigned assessments
      </Link>}>
      <section data-assessment-pre-start aria-labelledby={summary ? "before-start-heading" : "ready-heading"}
        className="op-surface @container p-4 sm:p-5">
        <div className={summary ? "grid items-start gap-4 @min-[48rem]:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]" : ""}>
          {summary ? (
            <div className="min-w-0 space-y-4">
              <h2 id="before-start-heading" className="text-lg font-semibold">Before you start</h2>
              <dl className="grid grid-cols-2 gap-2 @min-[40rem]:grid-cols-4">
                {[
                  ["Questions", summary.question_count],
                  ["Total points", summary.total_points],
                  ["Time limit", `${summary.duration_minutes} minutes`],
                  ["Attempts currently allowed", summary.attempts_allowed],
                ].map(([label, value]) => (
                  <div key={label} className="flex min-w-0 flex-col justify-between gap-1 rounded-lg border border-border bg-raised p-2.5">
                    <dt className="text-xs leading-4 text-muted-foreground">{label}</dt>
                    <dd className="text-sm font-semibold text-foreground tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              {summary.attempt_limit_override ? <p className="text-sm text-muted-foreground"><strong className="font-semibold text-foreground">Attempt limit:</strong> {summary.attempt_limit_override} total. A second attempt requires an explicit Teacher grant.</p> : null}
              {summary.instructions ? <div><h3 className="text-sm font-semibold">Instructions</h3><p className="mt-1 text-sm leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]">{summary.instructions}</p></div> : null}
              {summary.track_focus_changes ? <div className="rounded-lg border border-border bg-muted/50 p-3 text-sm leading-5 text-muted-foreground">
                <h3 className="mb-1 font-semibold text-foreground">Page-visibility recording</h3>
                <p>Your Teacher enabled page-visibility recording. Normal browser behavior may generate signals. These contextual signals are not proof of cheating, do not affect scores and do not automatically submit your work. Recording begins only while you are answering; delivery is best-effort.</p>
              </div> : null}
            </div>
          ) : null}
          <div className="min-w-0 rounded-xl border border-border bg-raised p-4">
            <h2 id="ready-heading" className="font-semibold">Ready to start?</h2>
            {timing.available_from || timing.due_at ? <dl aria-label="Assignment schedule" className="mt-3 space-y-1 text-sm text-muted-foreground">
              {timing.available_from ? <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-foreground">Opens:</dt><dd><time dateTime={timing.available_from}>{formatLocalDateTime(timing.available_from)}</time></dd></div> : null}
              {timing.due_at ? <div className="flex flex-wrap gap-x-2"><dt className="font-medium text-foreground">Due:</dt><dd><time dateTime={timing.due_at}>{formatLocalDateTime(timing.due_at)}</time></dd></div> : null}
            </dl> : null}
            <p className="mt-3 text-sm leading-5 text-muted-foreground">This is a timed assessment. The timer begins after you start.</p>
            <Button type="button" variant="default" size="lg" onClick={onStart} disabled={pending} className="mt-4 min-h-11 w-full @min-[48rem]:w-auto">
              {pending ? <><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />Starting assessment</> : "Start assessment"}
            </Button>
          </div>
        </div>
      </section>
    </OperationalPage>
  );
}

function LoadingState() {
  return (
    <div role="status" aria-live="polite" className="op-surface flex items-center gap-3 p-4 text-sm text-muted-foreground sm:p-6">
      <LoaderCircle aria-hidden="true" className="size-5 shrink-0 animate-spin text-primary" />
      Loading assessment.
    </div>
  );
}

function FinalizingExpiredState() {
  return (
    <section data-assignment-finalizing-expired role="status" aria-live="polite" className="op-surface p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-control bg-muted text-primary sm:size-11">
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-foreground sm:text-[1.375rem]">Time has ended</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">Finalizing the answers saved before the cutoff.</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">Unsaved changes made after the last confirmed save cannot be included.</p>
        </div>
      </div>
    </section>
  );
}

function FinalizationErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <UnavailableState
      finalization
      heading="Finalization needs another try"
      message={message}
      retry={retry}
    />
  );
}

function WithheldResultState({ gradingPending }: { gradingPending: boolean }) {
  return (
    <section data-assignment-result-withheld role="status" className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 sm:p-5">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
      <div>
        <h2 className="font-semibold text-foreground">
          {gradingPending ? "Submitted — awaiting teacher review" : "Submitted — awaiting teacher release"}
        </h2>
        <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">
          {gradingPending
            ? "Your work was submitted successfully. Your result will be available after your teacher reviews the responses that need grading."
            : "Your work was submitted successfully. Your result will be available after your teacher releases it."}
        </p>
      </div>
    </section>
  );
}

function UnavailableState({
  heading = "Assessment unavailable", message, retry, scheduling, schedule, finalization = false,
}: {
  heading?: string;
  message: string;
  retry?: () => void;
  scheduling?: SchedulingDenial;
  schedule?: Pick<StudentAssignmentListItem, "available_from" | "due_at">;
  finalization?: boolean;
}) {
  const times = [
    ["Opens", schedule?.available_from],
    ["Deadline", schedule?.due_at],
  ].filter(([, value]) => Boolean(value));
  const hasSchedule = times.length > 0;

  return (
    <section
      data-assignment-unavailable={finalization ? undefined : true}
      data-assignment-finalization-error={finalization ? true : undefined}
      role="alert"
      className="op-surface @container p-4 sm:p-6"
    >
      <div className={`grid items-start gap-5 ${hasSchedule
        ? "@min-[38rem]:grid-cols-[minmax(0,1.3fr)_minmax(15rem,1fr)] @min-[38rem]:gap-6"
        : ""}`}>
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <span className={`grid size-9 shrink-0 place-items-center rounded-control sm:size-11 ${scheduling === "not-open"
            ? "bg-muted text-primary"
            : "bg-danger-surface text-destructive"}`}>
            {scheduling === "not-open" ? <Clock aria-hidden="true" className="size-5" /> : <CircleAlert aria-hidden="true" className="size-5" />}
          </span>
          <div className="min-w-0 max-w-[58ch]">
            <h2 className="text-xl font-semibold text-foreground [overflow-wrap:anywhere] sm:text-[1.375rem]">{heading}</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{message}</p>
            {retry ? (
              <Button type="button" variant="outline" onClick={retry} className="mt-4">
                <RotateCw aria-hidden="true" className="size-4" />
                {finalization ? "Try finalization again" : scheduling ? "Refresh status" : "Try again"}
              </Button>
            ) : null}
            {scheduling === "deadline-passed" ? (
              <p className="mt-2 text-xs leading-5 text-muted-foreground">Refreshing checks availability. The deadline still applies.</p>
            ) : null}
          </div>
        </div>
        {hasSchedule ? (
          <div className="min-w-0 border-t border-border pt-4 @min-[38rem]:border-t-0 @min-[38rem]:border-l @min-[38rem]:pt-0 @min-[38rem]:pl-6">
            <h3 className="mb-2 text-sm font-semibold text-foreground">Assignment schedule</h3>
            <dl aria-label="Assignment schedule" className="grid gap-2.5">
              {times.map(([label, value]) => value ? (
                <div key={label} className="rounded-lg border border-border bg-raised px-3 py-2.5">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                    <time dateTime={value}>{formatLocalDateTime(value)}</time>
                  </dd>
                </div>
              ) : null)}
            </dl>
          </div>
        ) : null}
      </div>
    </section>
  );
}
