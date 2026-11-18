"use client";

import { ClipboardList, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAssignedAssessments } from "@/lib/assessments/client";
import type { StudentAssignmentListItem } from "@/lib/assessments/types";

const DUE_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_TIMER_DELAY_MS = 2_147_483_647;
const PAGE_SIZE = 10;

function listError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assigned assessments are available only to students.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your assigned assessments. Please try again.";
}

function formatLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

type ScheduleAvailability =
  | "unscheduled"
  | "upcoming"
  | "available"
  | "due-soon"
  | "late"
  | "timer-expired"
  | "deadline-passed";

function scheduleAvailability(
  assignment: StudentAssignmentListItem,
  now: number,
): ScheduleAvailability {
  if (!assignment.available_from && !assignment.due_at) return "unscheduled";

  if (
    assignment.available_from &&
    now < Date.parse(assignment.available_from)
  ) {
    return "upcoming";
  }
  if (assignment.due_at && now >= Date.parse(assignment.due_at)) {
    if (assignment.allow_late_submissions && assignment.attempt_expires_at && now >= Date.parse(assignment.attempt_expires_at)) return "timer-expired";
    return assignment.allow_late_submissions ? "late" : "deadline-passed";
  }
  const dueAt = assignment.due_at ? Date.parse(assignment.due_at) : NaN;
  if (Number.isFinite(dueAt) && dueAt > now && dueAt - now <= DUE_SOON_WINDOW_MS) {
    return "due-soon";
  }
  return "available";
}

function AssignmentStatusBadge({
  isSubmitted,
  assessmentStatus,
  availability,
}: {
  isSubmitted: boolean;
  assessmentStatus: StudentAssignmentListItem["assessment_status"];
  availability: ScheduleAvailability;
}) {
  const isClosed = assessmentStatus === "CLOSED";
  const isArchived = assessmentStatus === "ARCHIVED";
  let label = "Not submitted";
  let dataStatus = "NOT_SUBMITTED";
  let className = "border-border bg-muted font-semibold text-muted-foreground";

  if (isSubmitted) {
    label = "Submitted";
    dataStatus = "SUBMITTED";
    className =
      "border-emerald-200 bg-emerald-50 font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200";
  } else if (isArchived) {
    label = "Archived";
    dataStatus = "ARCHIVED";
    className =
      "border-slate-300 bg-slate-100 font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200";
  } else if (isClosed) {
    label = "Closed";
    dataStatus = "CLOSED";
    className =
      "border-slate-300 bg-slate-100 font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200";
  } else if (assessmentStatus === "PUBLISHED" && availability === "timer-expired") {
    label = "Time limit reached";
    dataStatus = "EXPIRED";
  } else if (assessmentStatus === "PUBLISHED" && availability === "late") {
    label = "Late";
    dataStatus = "LATE";
    className = "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200";
  } else if (assessmentStatus === "PUBLISHED" && availability === "upcoming") {
    label = "Upcoming";
    dataStatus = "UPCOMING";
    className =
      "border-amber-200 bg-amber-50 font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200";
  } else if (
    assessmentStatus === "PUBLISHED" &&
    availability === "deadline-passed"
  ) {
    label = "Deadline passed";
    dataStatus = "DEADLINE_PASSED";
    className =
      "border-slate-300 bg-slate-100 font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200";
  } else if (assessmentStatus === "PUBLISHED" && availability === "due-soon") {
    label = "Due soon";
    dataStatus = "DUE_SOON";
    className =
      "border-amber-200 bg-amber-50 font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200";
  } else if (
    assessmentStatus === "PUBLISHED" &&
    availability === "available"
  ) {
    label = "Available";
    dataStatus = "AVAILABLE";
    className =
      "border-sky-200 bg-sky-50 font-semibold text-sky-800 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-200";
  }

  return (
    <Badge
      data-assignment-status={dataStatus}
      variant="outline"
      className={className}
    >
      {label}
    </Badge>
  );
}

function StudentAssignmentListSkeleton() {
  return (
    <div role="status" aria-live="polite" className="min-w-0 overflow-hidden rounded-2xl border border-sky-100 bg-card dark:border-sky-900/40">
      <span className="sr-only">Loading assigned assessments.</span>
      {[0, 1, 2].map((item) => (
        <div key={item} aria-hidden="true" className="grid min-w-0 grid-cols-2 gap-3 border-b border-border p-3 last:border-b-0 sm:grid-cols-5">
          <Skeleton className="h-5 w-full bg-sky-100 dark:bg-sky-900/30" />
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}
    </div>
  );
}

function StudentAssignmentRecord({
  assignment,
  now,
}: {
  assignment: StudentAssignmentListItem;
  now: number;
}) {
  const availability = scheduleAvailability(assignment, now);
  const canStart =
    !assignment.is_submitted &&
    assignment.assessment_status === "PUBLISHED" &&
    (availability === "unscheduled" || availability === "available" || availability === "due-soon" || availability === "late");
  const actionLabel = assignment.is_submitted
    ? assignment.result_available ? "View result" : "View details"
    : canStart ? "Start assessment" : "View details";
  return (
    <tr className="align-top">
      <th scope="row" className="px-3 py-3 text-left font-normal [overflow-wrap:anywhere]">
        <h3 className="break-words text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
          {assignment.assessment_title}
        </h3>
      </th>
      <td className="space-y-2 px-3 py-3 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
        <AssignmentStatusBadge
          isSubmitted={assignment.is_submitted}
          assessmentStatus={assignment.assessment_status}
          availability={availability}
        />
        {!assignment.is_submitted && assignment.assessment_status === "CLOSED" ? (
          <p>This assessment is closed and can no longer be started or submitted.</p>
        ) : null}
        {!assignment.is_submitted &&
        assignment.assessment_status === "PUBLISHED" &&
        availability === "upcoming" ? (
          <p>Not available yet. You can view the details before it opens.</p>
        ) : null}
        {!assignment.is_submitted &&
        assignment.assessment_status === "PUBLISHED" &&
        availability === "deadline-passed" ? (
          <p>The deadline has passed. You can still view the assessment details.</p>
        ) : null}
        {assignment.is_submitted && assignment.assessment_status === "ARCHIVED" ? (
          <p>Archived historical record</p>
        ) : null}
        {!assignment.is_submitted &&
        assignment.assessment_status === "PUBLISHED" &&
        availability === "due-soon" ? (
          <p>Due within 24 hours. Complete this assessment before the listed deadline.</p>
        ) : null}
        {assignment.is_submitted && !assignment.result_available ? (
          <p>Awaiting teacher release</p>
        ) : null}
      </td>
      <td className="px-3 py-3 [overflow-wrap:anywhere]">
        {assignment.available_from || assignment.due_at ? (
          <dl className="space-y-2 text-xs leading-5 text-muted-foreground">
            {assignment.available_from ? (
              <div className="min-w-0">
                <dt className="font-medium text-foreground">Opens</dt>
                <dd className="mt-0.5 break-words">
                  <time dateTime={assignment.available_from}>
                    {formatLocalDateTime(assignment.available_from)}
                  </time>
                </dd>
              </div>
            ) : null}
            {assignment.due_at ? (
              <div className="min-w-0">
                <dt className="font-medium text-foreground">Deadline</dt>
                <dd className="mt-0.5 break-words">
                  <time dateTime={assignment.due_at}>
                    {formatLocalDateTime(assignment.due_at)}
                  </time>
                </dd>
              </div>
            ) : null}
          </dl>
        ) : <p className="text-xs leading-5 text-muted-foreground">No opening or deadline set.</p>}
      </td>
      <td className="px-3 py-3 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
        <time dateTime={assignment.assigned_at}>{formatLocalDateTime(assignment.assigned_at)}</time>
      </td>
      <td className="px-3 py-3">
        <div role="group" aria-label={`Actions for ${assignment.assessment_title}`} className="flex min-w-0 flex-wrap items-center gap-2">
          <Link
            id={`assignment-${assignment.id}-open`}
            href={`/workspace/assigned/${assignment.id}`}
            aria-label={`${actionLabel} for ${assignment.assessment_title}`}
            className="inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-3 py-2 text-center text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
          >
            <ClipboardList aria-hidden="true" className="size-4 shrink-0" />
            {actionLabel}
          </Link>
        </div>
      </td>
    </tr>
  );
}

export function StudentAssignmentList() {
  const [items, setItems] = useState<StudentAssignmentListItem[] | null>(null);
  const [referenceTime, setReferenceTime] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const [page, setPage] = useState(1);
  const generationRef = useRef(0);
  const clockRef = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadAssignedAssessments(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok) {
          const now = Date.now();
          clockRef.current = now;
          setItems(result.data);
          setReferenceTime(now);
          setError(null);
        } else {
          setError(listError(result.status));
        }
      })
      .catch(() => {
        if (
          controller.signal.aborted ||
          generationRef.current !== generation
        ) {
          return;
        }
        setError(listError(0));
      });

    return () => controller.abort();
  }, [requestVersion]);

  useEffect(() => {
    if (items === null || error !== null || clockRef.current === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    function schedule(now: number) {
      let next = Infinity;
      for (const assignment of items ?? []) {
        if (assignment.is_submitted || assignment.assessment_status !== "PUBLISHED") continue;
        const opensAt = assignment.available_from ? Date.parse(assignment.available_from) : NaN;
        if (Number.isFinite(opensAt) && opensAt > now) {
          next = Math.min(next, opensAt);
          continue; // Upcoming wins; no warning transition before opening.
        }
        const dueAt = assignment.due_at ? Date.parse(assignment.due_at) : NaN;
        const attemptExpiry = assignment.allow_late_submissions && assignment.attempt_expires_at ? Date.parse(assignment.attempt_expires_at) : NaN;
        for (const boundary of [dueAt - DUE_SOON_WINDOW_MS, dueAt, attemptExpiry]) {
          if (Number.isFinite(boundary) && boundary > now) next = Math.min(next, boundary);
        }
      }
      if (Number.isFinite(next)) {
        // Recheck long-future schedules without overflowing the browser timer.
        // A boundary crossed since loading gets one immediate re-evaluation.
        timer = setTimeout(refreshTime, Math.max(0, Math.min(MAX_TIMER_DELAY_MS, next - Date.now())));
      }
    }

    function refreshTime() {
      if (disposed) return;
      clearTimeout(timer);
      timer = undefined;
      const now = Date.now();
      clockRef.current = now;
      setReferenceTime(now);
      schedule(now);
    }

    function onVisible() {
      if (document.visibilityState === "visible") refreshTime();
    }

    schedule(clockRef.current);
    window.addEventListener("focus", refreshTime);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("focus", refreshTime);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [items, error]);

  if (error) {
    return (
      <section
        id="student-assignment-list-error"
        role="alert"
        tabIndex={-1}
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
      >
        <h2 className="text-lg font-semibold">
          Assigned assessments unavailable
        </h2>
        <p className="mt-2 text-sm leading-6">{error}</p>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            setItems(null);
            setReferenceTime(null);
            setPage(1);
            setError(null);
            setRequestVersion((value) => value + 1);
          }}
          className="mt-5 h-11 rounded-xl border-red-200 bg-white px-4 text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  }

  if (items === null || referenceTime === null) {
    return <StudentAssignmentListSkeleton />;
  }

  const visibleItems = items.filter(
    (assignment) => assignment.is_submitted || assignment.assessment_status !== "ARCHIVED",
  );
  const totalPages = Math.max(1, Math.ceil(visibleItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  if (page !== currentPage) setPage(currentPage);
  const pageItems = visibleItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  if (visibleItems.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-sky-300 bg-card px-6 py-12 text-center dark:border-sky-800/60">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
          <ClipboardList aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-foreground sm:text-2xl">
          No assessments assigned yet.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
          When a teacher assigns you an assessment, it will appear here ready to
          complete.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="assigned-assessments-heading" className="min-w-0 max-w-full">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <p className="text-sm font-semibold text-sky-800 dark:text-sky-300">Assigned to you</p>
          <h2
            id="assigned-assessments-heading"
            className="sr-only"
          >
            Assigned assessment list
          </h2>
        </div>
        <p className="shrink-0 text-sm text-muted-foreground">
          {visibleItems.length} {visibleItems.length === 1 ? "assessment" : "assessments"}
        </p>
      </div>
      <div role="region" aria-label="Assigned assessments table" tabIndex={0}
        className="mt-3 max-w-full overflow-x-auto rounded-2xl border border-sky-100 bg-card focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-sky-900/40">
        <table className="w-full min-w-[64rem] table-fixed text-left text-sm">
          <caption className="sr-only">Assigned assessments in the provided order. Ten assessments per page.</caption>
          <thead className="border-b border-border bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="w-[28%] px-3 py-3">Assessment</th>
              <th scope="col" className="w-[20%] px-3 py-3">Status</th>
              <th scope="col" className="w-[22%] px-3 py-3">Schedule</th>
              <th scope="col" className="w-[14%] px-3 py-3">Assigned</th>
              <th scope="col" className="w-[16%] px-3 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pageItems.map((assignment) => (
              <StudentAssignmentRecord
                key={assignment.id}
                assignment={assignment}
                now={referenceTime}
              />
            ))}
          </tbody>
        </table>
      </div>
      <nav aria-label="Assigned assessment pages" className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p role="status" aria-live="polite" aria-atomic="true" className="text-sm text-muted-foreground">
          Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, visibleItems.length)} of {visibleItems.length} {visibleItems.length === 1 ? "assessment" : "assessments"} · Page {currentPage} of {totalPages}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next</Button>
        </div>
      </nav>
    </section>
  );
}
