"use client";

import { ArrowRight, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadStudentDashboardSummary } from "@/lib/assessments/client";
import { cn } from "@/lib/utils";
import type {
  StudentDashboardAssessment,
  StudentDashboardResult,
  StudentDashboardSummary,
} from "@/lib/assessments/types";

const panelClass = "min-w-0 rounded-2xl border border-[#d1deea] bg-card p-4 shadow-[0_2px_4px_rgba(15,23,42,0.03),0_12px_28px_-18px_rgba(15,23,42,0.16)] sm:p-5 dark:border-sky-900/50 dark:shadow-none";
const detailLinkClass = "inline-flex min-h-11 items-center justify-center rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function Schedule({ item }: { item: StudentDashboardAssessment }) {
  const fields = [
    ["Opens", item.available_from],
    ["Deadline", item.due_at],
    ["Attempt cutoff", item.effective_cutoff !== item.due_at ? item.effective_cutoff : null],
  ] as const;
  return (
    <dl className="mt-4 space-y-2 text-sm">
      {fields.map(([label, value]) => value ? (
        <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words text-foreground"><time dateTime={value}>{formatDate(value)}</time></dd>
        </div>
      ) : null)}
    </dl>
  );
}

function ScoreMeter({ label, value }: { label: string; value: number }) {
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={value} aria-valuetext={`${value}%`}
      className="mt-2 h-2 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-950">
      <div className="h-full rounded-full bg-sky-600 dark:bg-sky-400" style={{ width: `${value}%` }} />
    </div>
  );
}

function NextAssessment({ item, hasAssignments, hasUnsubmitted }: { item: StudentDashboardAssessment | null; hasAssignments: boolean; hasUnsubmitted: boolean }) {
  const label = item?.action === "CONTINUE" ? "Continue assessment"
    : item?.action === "FINALIZE_EXPIRED" ? "Finish expired attempt" : "Start assessment";
  return (
    <section aria-labelledby="student-next-heading" className={cn(panelClass, "border-sky-200 bg-sky-50/70 lg:col-span-7 dark:border-sky-800/70 dark:bg-sky-950/25")}>
      <h3 id="student-next-heading" className="text-sm font-semibold tracking-wide text-sky-900 dark:text-sky-200">Next Assessment</h3>
      {item ? (
        <>
          <h4 className="mt-3 break-words text-2xl font-semibold tracking-tight text-foreground">{item.assessment_title}</h4>
          <p className="mt-2 text-sm text-muted-foreground">
            Attempt {item.attempt_number}{item.duration_minutes !== null ? ` · ${item.duration_minutes} minute time limit` : ""}
          </p>
          {item.action === "FINALIZE_EXPIRED" ? (
            <p className="mt-3 text-sm leading-6 text-foreground">The time limit has ended. Open this attempt to finish submitting your saved answers.</p>
          ) : null}
          <Schedule item={item} />
          <Link href={`/workspace/assigned/${item.assignment_id}`} aria-label={`${label} for ${item.assessment_title}`}
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-sky-800 px-5 py-2.5 text-sm font-semibold text-white outline-none transition hover:bg-sky-900 focus-visible:ring-3 focus-visible:ring-sky-500/40 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300">
            {label}<ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </>
      ) : (
        <div className="py-3">
          <p className="text-lg font-semibold text-foreground">{hasAssignments ? "No assessment needs action right now." : "No assessments assigned yet."}</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{hasUnsubmitted ? "Some assessments remain unsubmitted, but nothing currently needs action." : "When an assessment is available, you can open it here."}</p>
        </div>
      )}
    </section>
  );
}

function PerformanceTrend({ results }: { results: StudentDashboardResult[] }) {
  const [expanded, setExpanded] = useState(false);
  const displayed = expanded ? results : results.slice(-5);
  return (
    <section aria-labelledby="student-trend-heading" className={`${panelClass} lg:col-span-7`}>
      <h3 id="student-trend-heading" className="text-lg font-semibold text-foreground">Performance Trend</h3>
      {results.length >= 2 ? (
        <figure className="mt-3">
          <figcaption className="text-sm text-muted-foreground">Released assessment scores, oldest to newest.</figcaption>
          <ol id="student-trend-list" className="mt-4 space-y-3" aria-label="Performance scores, oldest to newest">
            {displayed.map((result) => (
              <li key={result.submission_id}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words text-sm font-medium text-foreground">{result.assessment_title}</p>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{result.percentage}%</span>
                </div>
                <ScoreMeter label={`Score for ${result.assessment_title}, ${formatDate(result.submitted_at)}`} value={result.percentage} />
                <p className="mt-1 text-xs leading-5 text-muted-foreground"><time dateTime={result.submitted_at}>{formatDate(result.submitted_at)}</time></p>
              </li>
            ))}
          </ol>
          {results.length > 5 ? <Button type="button" variant="outline" className="mt-4 min-h-11" aria-expanded={expanded} aria-controls="student-trend-list" onClick={() => setExpanded((value) => !value)}>{expanded ? "Show less" : "Show more"}</Button> : null}
        </figure>
      ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">At least two released assessment results are needed to show a trend.</p>}
    </section>
  );
}

function summaryError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "This dashboard is available only to students.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your dashboard summary. Please try again.";
}

function StudentDashboardSummarySkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid gap-5 lg:grid-cols-12"
    >
      <span className="sr-only">Loading your dashboard summary.</span>
      <Skeleton className="h-28 rounded-2xl lg:col-span-12" />
      <Skeleton className="h-64 rounded-2xl lg:col-span-7" />
      <Skeleton className="h-64 rounded-2xl lg:col-span-5" />
      <Skeleton className="h-52 rounded-2xl lg:col-span-7" />
      <Skeleton className="h-52 rounded-2xl lg:col-span-5" />
    </div>
  );
}

function SummaryMetric({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: number;
  emphasis?: boolean;
}) {
  return (
    <div
      data-attention-metric={emphasis ? "true" : undefined}
      className={`min-w-0 p-5 ${
        emphasis ? "bg-sky-50/80 dark:bg-sky-950/40" : "bg-card"
      }`}
    >
      <dt className="text-sm leading-5 text-muted-foreground">{label}</dt>
      <dd className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-foreground">
        {value}
      </dd>
    </div>
  );
}

export function StudentDashboardSummaryPanel({ learningTools }: { learningTools?: ReactNode }) {
  const [summary, setSummary] = useState<StudentDashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);
  const [skillsExpanded, setSkillsExpanded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadStudentDashboardSummary(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok) {
          setSummary(result.data);
          setError(null);
        } else {
          setError(summaryError(result.status));
        }
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          generationRef.current !== generation ||
          (reason instanceof DOMException && reason.name === "AbortError")
        ) {
          return;
        }
        setError(summaryError(0));
      });

    return () => controller.abort();
  }, [requestVersion]);

  if (error) {
    return (
      <div className="grid items-start gap-5 lg:grid-cols-12"><section
        id="student-dashboard-summary-error"
        role="alert"
        tabIndex={-1}
        className="min-w-0 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 lg:col-span-7 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
      >
        <h2 className="text-lg font-semibold">Dashboard summary unavailable</h2>
        <p className="mt-2 text-sm leading-6">{error}</p>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            setSummary(null);
            setError(null);
            setRequestVersion((value) => value + 1);
          }}
          className="mt-5 h-11 rounded-xl border-red-200 bg-white px-4 text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>{learningTools}</div>
    );
  }

  if (summary === null) return <div className="grid items-start gap-5 lg:grid-cols-12"><div className="min-w-0 lg:col-span-7"><StudentDashboardSummarySkeleton /></div>{learningTools}</div>;

  return (
    <div data-student-operational-dashboard className="grid items-start gap-5 lg:grid-cols-12">
      <section aria-labelledby="student-overview-heading" className="min-w-0 lg:col-span-12">
        <h3 id="student-overview-heading" className="mb-3 text-sm font-semibold text-muted-foreground">Assignment Overview</h3>
        <dl className="grid gap-px overflow-hidden rounded-2xl border border-[#d1deea] bg-[#d1deea] shadow-[0_8px_24px_-20px_rgba(15,23,42,0.25)] sm:grid-cols-3 dark:border-sky-900/50 dark:bg-sky-900/50 dark:shadow-none">
          <SummaryMetric label="Assigned to you" value={summary.assignments_total} />
          <SummaryMetric label="Not submitted" value={summary.not_submitted_total} emphasis />
          <SummaryMetric label="Submitted" value={summary.submitted_total} />
        </dl>
      </section>
      <NextAssessment item={summary.next_assessment} hasAssignments={summary.assignments_total > 0} hasUnsubmitted={summary.not_submitted_total > 0} />
      {learningTools}
      <section aria-labelledby="student-upcoming-heading" className={`${panelClass} lg:col-span-12`}>
        <h3 id="student-upcoming-heading" className="text-lg font-semibold text-foreground">Upcoming Assessments</h3>
        {summary.upcoming_assessments.length > 0 ? (
          <>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Not available yet. These assessments will open at their scheduled time.</p>
            <ul className="mt-3 divide-y divide-border">
              {summary.upcoming_assessments.map((item) => (
                <li key={item.assignment_id} className="py-4 first:pt-0 last:pb-0">
                  <h4 className="break-words text-sm font-semibold text-foreground">{item.assessment_title}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">Attempt {item.attempt_number}</p>
                  <Schedule item={item} />
                </li>
              ))}
            </ul>
          </>
        ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No upcoming assessments scheduled.</p>}
      </section>
      <section aria-labelledby="student-recent-heading" className={`${panelClass} lg:col-span-12`}>
        <h3 id="student-recent-heading" className="text-lg font-semibold text-foreground">Recent Results</h3>
        {summary.recent_results.length > 0 ? (
          <ul className="mt-3 divide-y divide-border">
            {summary.recent_results.map((result) => (
              <li key={result.submission_id} className="flex min-w-0 flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                <div className="min-w-0">
                  <h4 className="break-words text-base font-semibold text-foreground">{result.assessment_title}</h4>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground"><time dateTime={result.submitted_at}>{formatDate(result.submitted_at)}</time></p>
                </div>
                <div className="flex flex-wrap items-center gap-4 sm:shrink-0">
                  <p className="text-sm font-semibold tabular-nums text-foreground">{result.earned_points}/{result.total_points} ({result.percentage}%)</p>
                  <Link href={`/workspace/assigned/${result.assignment_id}`} aria-label={`View result for ${result.assessment_title}`} className={detailLinkClass}>
                    View result
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No released results are available yet. Results appear after grading and teacher release requirements are complete.</p>}
      </section>
      <PerformanceTrend results={summary.performance_trend} />
      <section aria-labelledby="student-skills-heading" className={`${panelClass} lg:col-span-5`}>
        <h3 id="student-skills-heading" className="text-lg font-semibold text-foreground">Skill Progress</h3>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {summary.results_sampled > 0
            ? `Based on your ${summary.results_sampled} most recent released assessment${summary.results_sampled === 1 ? "" : "s"} (up to 20), not lifetime mastery.`
            : "Skill progress uses your most recent released assessments (up to 20), not lifetime mastery."}
        </p>
        {summary.skill_progress.length > 0 ? (
          <ul id="student-skills-list" className="mt-4 space-y-3">
            {(skillsExpanded ? summary.skill_progress : summary.skill_progress.slice(0, 5)).map((skill) => (
              <li key={skill.skill_id}>
                <div className="flex items-start justify-between gap-3">
                  <h4 className="min-w-0 break-words text-sm font-medium text-foreground">{skill.skill_name}</h4>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{skill.percentage}%</span>
                </div>
                <ScoreMeter label={`Performance for ${skill.skill_name}`} value={skill.percentage} />
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{skill.earned} of {skill.possible} points · {skill.level}</p>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No skill breakdown is available for the released results in this sample.</p>}
        {summary.skill_progress.length > 5 ? <Button type="button" variant="outline" className="mt-4 min-h-11" aria-expanded={skillsExpanded} aria-controls="student-skills-list" onClick={() => setSkillsExpanded((value) => !value)}>{skillsExpanded ? "Show less" : "Show more"}</Button> : null}
      </section>
    </div>
  );
}
