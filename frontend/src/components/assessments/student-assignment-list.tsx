"use client";

import { CalendarClock, ClipboardList, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAssignedAssessments } from "@/lib/assessments/client";
import type { StudentAssignmentListItem } from "@/lib/assessments/types";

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

function formatAssignedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function AssignmentStatusBadge({
  isSubmitted,
  assessmentStatus,
}: {
  isSubmitted: boolean;
  assessmentStatus: StudentAssignmentListItem["assessment_status"];
}) {
  const isClosed = assessmentStatus === "CLOSED";
  const isArchived = assessmentStatus === "ARCHIVED";
  const label = isSubmitted ? "Submitted" : isArchived ? "Archived" : isClosed ? "Closed" : "Not submitted";
  return (
    <Badge
      data-assignment-status={isSubmitted ? "SUBMITTED" : isArchived ? "ARCHIVED" : isClosed ? "CLOSED" : "NOT_SUBMITTED"}
      variant="outline"
      className={
        isSubmitted
          ? "border-emerald-200 bg-emerald-50 font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
          : isClosed || isArchived
            ? "border-slate-300 bg-slate-100 font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200"
          : "border-border bg-muted font-semibold text-muted-foreground"
      }
    >
      {label}
    </Badge>
  );
}

function StudentAssignmentListSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Loading assigned assessments.</span>
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="rounded-2xl border border-sky-100 bg-card p-5 dark:border-sky-900/40"
        >
          <Skeleton className="h-5 w-2/3 bg-sky-100 dark:bg-sky-900/30" />
          <Skeleton className="mt-3 h-4 w-1/3" />
          <Skeleton className="mt-6 h-10 w-full" />
        </div>
      ))}
    </div>
  );
}

function StudentAssignmentCard({
  assignment,
}: {
  assignment: StudentAssignmentListItem;
}) {
  const canStart =
    !assignment.is_submitted && assignment.assessment_status === "PUBLISHED";
  return (
    <Card className="gap-0 rounded-2xl border border-sky-100 bg-card py-0 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] ring-0 dark:border-sky-900/40 dark:shadow-none">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <AssignmentStatusBadge
              isSubmitted={assignment.is_submitted}
              assessmentStatus={assignment.assessment_status}
            />
            <h2 className="mt-3 break-words text-xl font-semibold tracking-tight text-foreground">
              {assignment.assessment_title}
            </h2>
          </div>
          <div className="w-full shrink-0 sm:w-auto">
            <Link
              id={`assignment-${assignment.id}-open`}
              href={`/workspace/assigned/${assignment.id}`}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:w-auto dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
            >
              <ClipboardList aria-hidden="true" className="size-4" />
              {assignment.is_submitted
                ? "View result"
                : canStart
                  ? "Start assessment"
                  : "View details"}
              <span className="sr-only">
                {" "}
                for {assignment.assessment_title}
              </span>
            </Link>
          </div>
        </div>
        {!assignment.is_submitted && assignment.assessment_status === "CLOSED" ? (
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            This assessment is closed and can no longer be started or submitted.
          </p>
        ) : null}
        {assignment.is_submitted && assignment.assessment_status === "ARCHIVED" ? (
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Archived historical record
          </p>
        ) : null}
        <p className="mt-5 flex items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <CalendarClock aria-hidden="true" className="size-4" />
          Assigned {formatAssignedAt(assignment.assigned_at)}
        </p>
      </CardContent>
    </Card>
  );
}

export function StudentAssignmentList() {
  const [items, setItems] = useState<StudentAssignmentListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);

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
          setItems(result.data);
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

  if (items === null) return <StudentAssignmentListSkeleton />;

  const visibleItems = items.filter(
    (assignment) => assignment.is_submitted || assignment.assessment_status !== "ARCHIVED",
  );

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
    <section aria-labelledby="assigned-assessments-heading">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-sky-800 dark:text-sky-300">Assigned to you</p>
          <h2
            id="assigned-assessments-heading"
            className="mt-1 text-xl font-semibold text-foreground"
          >
            Your assigned assessments
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">
          {visibleItems.length} {visibleItems.length === 1 ? "assessment" : "assessments"}
        </p>
      </div>
      <div className="mt-4 space-y-4">
        {visibleItems.map((assignment) => (
          <StudentAssignmentCard key={assignment.id} assignment={assignment} />
        ))}
      </div>
    </section>
  );
}
