"use client";

import { CalendarClock, ClipboardCheck, Eye } from "lucide-react";
import Link from "next/link";

import { Card, CardContent } from "@/components/ui/card";
import type { TeacherResultListItem } from "@/lib/assessments/types";

function formatSubmittedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function studentDisplayName(result: TeacherResultListItem): string {
  const fullName = [result.student_first_name.trim(), result.student_last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName || result.student_username;
}

interface TeacherResultListProps {
  assessmentId: number;
  results: TeacherResultListItem[];
}

export function TeacherResultList({
  assessmentId,
  results,
}: TeacherResultListProps) {
  if (results.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-sky-300 bg-card px-6 py-12 text-center dark:border-sky-800/60">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
          <ClipboardCheck aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-foreground sm:text-2xl">
          No submitted results yet.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
          Results appear here once an assigned student submits this
          assessment.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="teacher-results-heading">
      <div className="flex items-end justify-between gap-4">
        <h2
          id="teacher-results-heading"
          className="text-xl font-semibold text-foreground"
        >
          Submitted results
        </h2>
        <p className="text-sm text-muted-foreground">
          {results.length} {results.length === 1 ? "result" : "results"}
        </p>
      </div>
      <div className="mt-4 space-y-3">
        {results.map((result) => (
          <Card
            key={result.submission_id}
            className="gap-0 rounded-2xl border border-sky-100 bg-card py-0 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] ring-0 dark:border-sky-900/40 dark:shadow-none"
          >
            <CardContent className="p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  {result.grading_pending ? (
                    <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                      Awaiting teacher review
                    </p>
                  ) : (
                    <p className="text-sm font-semibold text-sky-900 dark:text-sky-200">
                      Score {result.earned_points} / {result.total_points}
                      <span className="ml-2 font-normal text-muted-foreground">
                        Percentage {result.percentage}%
                      </span>
                    </p>
                  )}
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
                    <span>Attempt {result.attempt_number}</span>
                    {result.is_official ? (
                      <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                        Official result
                      </span>
                    ) : null}
                  </p>
                  <h3 className="mt-2 break-words text-lg font-semibold tracking-tight text-foreground">
                    {studentDisplayName(result)}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {result.student_username}
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <CalendarClock aria-hidden="true" className="size-4" />
                    Submitted {formatSubmittedAt(result.submitted_at)}
                  </p>
                </div>
                <div className="w-full shrink-0 sm:w-auto">
                  <Link
                    href={`/workspace/assessments/assign/${assessmentId}/results/${result.assignment_id}?submissionId=${result.submission_id}`}
                    aria-label={`View Attempt ${result.attempt_number} result for ${studentDisplayName(result)}`}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:w-auto dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
                  >
                    <Eye aria-hidden="true" className="size-4" />
                    {result.grading_pending ? "Review answers" : "View result"}
                  </Link>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
