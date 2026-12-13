"use client";

import { ArrowRight, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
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

const panelClass = "min-w-0 rounded-2xl border border-border bg-card p-3.5 shadow-[0_2px_4px_rgba(15,23,42,0.03),0_12px_28px_-18px_rgba(15,23,42,0.16)] sm:p-4 dark:shadow-none";
const activityGrid = "grid min-w-0 items-start gap-3 @min-[51rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]";
const detailLinkClass = "inline-flex min-h-11 items-center justify-center rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function Schedule({ item, featured = false }: { item: StudentDashboardAssessment; featured?: boolean }) {
  const fields = [
    ["Opens", item.available_from],
    ["Deadline", item.due_at],
    ["Attempt cutoff", item.effective_cutoff !== item.due_at ? item.effective_cutoff : null],
  ] as const;
  if (!fields.some(([, value]) => value !== null)) return null;
  return (
    <dl className={cn(
      "mt-1.5 grid gap-x-3 gap-y-0.5 text-xs leading-5 tabular-nums",
      featured ? "mt-2 @min-[25rem]:flex @min-[25rem]:flex-wrap @min-[25rem]:gap-x-5" : "@min-[25rem]:flex @min-[25rem]:flex-wrap",
    )}>
      {fields.map(([label, value]) => value !== null ? (
        <div key={label} className={cn("flex min-w-0 flex-wrap gap-x-2", featured && "justify-between @min-[25rem]:block")}>
          <dt className={featured ? "text-sky-200" : "text-muted-foreground"}>{label}</dt>
          <dd className={featured ? "break-words text-white" : "break-words text-foreground"}>
            <time dateTime={value}>{formatDate(value)}</time>
          </dd>
        </div>
      ) : null)}
    </dl>
  );
}

function ScoreMeter({ label, value }: { label: string; value: number }) {
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={value} aria-valuetext={`${value}%`}
      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-950">
      <div className="h-full rounded-full bg-sky-600 dark:bg-sky-400" style={{ width: `${value}%` }} />
    </div>
  );
}

function NextAssessment({ item, hasAssignments, hasUnsubmitted }: { item: StudentDashboardAssessment | null; hasAssignments: boolean; hasUnsubmitted: boolean }) {
  const label = item?.action === "CONTINUE" ? "Continue assessment"
    : item?.action === "FINALIZE_EXPIRED" ? "Finish expired attempt" : "Start assessment";
  return (
    <section aria-labelledby="student-next-heading" className="@container relative min-w-0 overflow-hidden rounded-2xl border border-[#0b4569] bg-[#073452] p-3.5 text-white shadow-[0_2px_4px_rgba(8,47,73,0.14),0_18px_42px_rgba(8,47,73,0.18)] sm:p-4 dark:border-sky-700 dark:bg-sky-950">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-20 size-56 rounded-full bg-sky-400/10" />
      <div className="relative min-w-0">
        <h3 id="student-next-heading" className="text-sm font-semibold tracking-wide text-sky-200">Next Assessment</h3>
        {item ? (
          <>
            <h4 className="mt-1 text-lg leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-xl">{item.assessment_title}</h4>
            <p className="mt-1 text-xs leading-5 text-sky-100">
              Attempt {item.attempt_number}{item.duration_minutes !== null ? ` · ${item.duration_minutes} minute time limit` : ""}
            </p>
            {item.action === "FINALIZE_EXPIRED" ? (
              <p className="mt-2 text-sm leading-5 text-sky-100">The time limit has ended. Open this attempt to finish submitting your saved answers.</p>
            ) : null}
            <Schedule item={item} featured />
            <Link href={`/workspace/assigned/${item.assignment_id}`} aria-label={`${label} for ${item.assessment_title}`}
              className="mt-3 inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl border border-sky-200/80 bg-sky-800 px-5 py-2.5 text-sm font-semibold text-white outline-none transition hover:bg-sky-900 focus-visible:ring-3 focus-visible:ring-sky-300 dark:border-transparent dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300">
              {label}<ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          </>
        ) : (
          <div className="mt-1">
            <p className="text-base font-semibold">{hasAssignments ? "No assessment needs action right now." : "No assessments assigned yet."}</p>
            <p className="mt-1 text-sm leading-5 text-sky-100">{hasUnsubmitted ? "Some assessments remain unsubmitted, but nothing currently needs action." : "When an assessment is available, you can open it here."}</p>
          </div>
        )}
      </div>
    </section>
  );
}

const trendPlot = { width: 600, height: 150, insetX: 10, insetY: 12 };
const trendTicks = [100, 50, 0];
const trendScoreY = (score: number) => trendPlot.insetY + (100 - score) * (trendPlot.height - 2 * trendPlot.insetY) / 100;

function PerformanceTrend({ results }: { results: StudentDashboardResult[] }) {
  const [expanded, setExpanded] = useState(false);
  const fillId = useId();
  const displayed = expanded ? results : results.slice(-5);
  const left = trendPlot.insetX;
  const right = trendPlot.width - left;
  const bottom = trendScoreY(0);
  const points = displayed.map((result, index) => ({
    id: result.submission_id,
    x: left + (right - left) * index / Math.max(1, displayed.length - 1),
    y: trendScoreY(result.percentage),
  }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");
  const xPercent = (x: number) => `${100 * x / trendPlot.width}%`;
  const yPercent = (y: number) => `${100 * y / trendPlot.height}%`;
  return (
    <section aria-labelledby="student-trend-heading" className={panelClass}>
      <h3 id="student-trend-heading" className="font-semibold text-foreground">Performance Trend</h3>
      {results.length >= 2 ? (
        <figure className="mt-1.5">
          <figcaption id="student-trend-caption" className="text-xs leading-5 text-muted-foreground">Released assessment scores, oldest to newest. Spacing follows result order.</figcaption>
          <div className="mt-2 grid grid-cols-[2.5rem_minmax(0,1fr)] items-stretch gap-1">
            <div aria-hidden="true" className="relative text-xs text-muted-foreground tabular-nums">
              {trendTicks.map((value) => (
                <span key={value} className="absolute right-0 -translate-y-1/2" style={{ top: yPercent(trendScoreY(value)) }}>{value}%</span>
              ))}
            </div>
            <svg role="img" aria-label="Released assessment score line chart, 0 to 100 percent" aria-describedby="student-trend-caption"
              className="block aspect-[4/1] min-h-24 w-full max-w-[45rem] text-sky-700 @min-[51rem]:min-h-[8.75rem] dark:text-sky-400">
              {trendTicks.map((value) => {
                const y = yPercent(trendScoreY(value));
                return <line key={value} x1={xPercent(left)} x2={xPercent(right)} y1={y} y2={y} className="stroke-border" />;
              })}
              <svg width="100%" height="100%" viewBox={`0 0 ${trendPlot.width} ${trendPlot.height}`} preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id={fillId} x1="0" x2="0" y1={trendScoreY(100)} y2={bottom} gradientUnits="userSpaceOnUse">
                    <stop stopColor="currentColor" stopOpacity=".25" />
                    <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <polygon points={`${left},${bottom} ${line} ${right},${bottom}`} fill={`url(#${fillId})`} />
                <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
              {/* Keep markers circular when the plot height is clamped. */}
              {points.map(({ id, x, y }) => (
                <circle key={id} data-submission-id={id} cx={xPercent(x)} cy={yPercent(y)} r="2.5" fill="currentColor" />
              ))}
            </svg>
          </div>
          <ol id="student-trend-list" className="mt-2 divide-y divide-border border-t border-border" aria-label="Performance scores, oldest to newest">
            {displayed.map((result) => (
              <li key={result.submission_id} className="flex items-baseline justify-between gap-2 py-1.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">{result.assessment_title}</p>
                  <time className="block text-xs text-muted-foreground" dateTime={result.submitted_at}>{formatDate(result.submitted_at)}</time>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{result.percentage}%</span>
              </li>
            ))}
          </ol>
          {results.length > 5 ? <Button type="button" variant="outline" className="mt-2 min-h-11" aria-expanded={expanded} aria-controls="student-trend-list" onClick={() => setExpanded((value) => !value)}>{expanded ? "Show less" : "Show more"}</Button> : null}
        </figure>
      ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">At least two released assessment results are needed to show a trend.</p>}
    </section>
  );
}

function summaryError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Your account does not have permission to access this dashboard.";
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
      className="grid gap-2"
    >
      <span className="sr-only">Loading your dashboard summary.</span>
      <Skeleton className="h-20 rounded-2xl" />
      <div className="grid grid-cols-3 gap-2">
        <Skeleton className="h-9 rounded-xl" />
        <Skeleton className="h-9 rounded-xl" />
        <Skeleton className="h-9 rounded-xl" />
      </div>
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
      className={cn("flex min-w-0 flex-col justify-between gap-0.5 rounded-lg border px-2 py-1.5",
        emphasis ? "border-[#0b4569] bg-[#073452] dark:border-sky-700 dark:bg-sky-950" : "border-border bg-card")}
    >
      <dt className={cn("text-xs leading-4", emphasis ? "text-sky-100" : "text-muted-foreground")}>{label}</dt>
      <dd className={cn("text-lg leading-6 font-semibold tabular-nums [overflow-wrap:anywhere]", emphasis ? "text-white" : "text-foreground")}>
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

  if (error || summary === null) {
    return (
      <div className="@container">
        <div className={activityGrid}>
          {error ? (
            <section id="student-dashboard-summary-error" role="alert" tabIndex={-1}
              className="min-w-0 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
              <h2 className="text-lg font-semibold">Dashboard summary unavailable</h2>
              <p className="mt-2 text-sm leading-6">{error}</p>
              <Button type="button" variant="outline" size="lg" onClick={() => {
                setSummary(null);
                setError(null);
                setRequestVersion((value) => value + 1);
              }} className="mt-3 h-11 rounded-xl border-red-200 bg-white px-4 text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40">
                <RotateCw aria-hidden="true" className="size-4" />Try again
              </Button>
            </section>
          ) : <StudentDashboardSummarySkeleton />}
          {learningTools}
        </div>
      </div>
    );
  }

  return (
    <div data-student-operational-dashboard className="@container space-y-3">
      <div className={activityGrid}>
        <NextAssessment item={summary.next_assessment} hasAssignments={summary.assignments_total > 0} hasUnsubmitted={summary.not_submitted_total > 0} />
        <div className="grid min-w-0 gap-3">
          <section aria-labelledby="student-overview-heading" className="min-w-0 rounded-2xl border border-border bg-card p-2.5">
            <h3 id="student-overview-heading" className="mb-1.5 text-sm font-semibold">Assignment Overview</h3>
            <dl className="grid grid-cols-3 gap-1.5">
              <SummaryMetric label="Assigned to you" value={summary.assignments_total} />
              <SummaryMetric label="Not submitted" value={summary.not_submitted_total} emphasis />
              <SummaryMetric label="Submitted" value={summary.submitted_total} />
            </dl>
          </section>
          {learningTools}
        </div>
      </div>
      <div className="grid min-w-0 items-start gap-3 @min-[51rem]:grid-cols-2">
        <section aria-labelledby="student-upcoming-heading" className={cn("@container", panelClass)}>
          <h3 id="student-upcoming-heading" className="font-semibold text-foreground">Upcoming Assessments</h3>
          {summary.upcoming_assessments.length > 0 ? (
            <>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">Not available yet. These assessments will open at their scheduled time.</p>
              <ul className="mt-1 divide-y divide-border">
                {summary.upcoming_assessments.map((item) => (
                  <li key={item.assignment_id} className="py-1.5 last:pb-0">
                    <h4 className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{item.assessment_title}</h4>
                    <p className="text-xs text-muted-foreground">Attempt {item.attempt_number}</p>
                    <Schedule item={item} />
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="mt-2 text-sm leading-5 text-muted-foreground">No upcoming assessments scheduled.</p>}
        </section>
        <section aria-labelledby="student-recent-heading" className={cn("@container", panelClass)}>
          <h3 id="student-recent-heading" className="font-semibold text-foreground">Recent Results</h3>
          {summary.recent_results.length > 0 ? (
            <ul className="mt-1 divide-y divide-border">
              {summary.recent_results.map((result) => (
                <li key={result.submission_id} className="flex min-w-0 flex-col gap-1 py-1.5 last:pb-0 @min-[25rem]:flex-row @min-[25rem]:items-center @min-[25rem]:justify-between @min-[25rem]:gap-3">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{result.assessment_title}</h4>
                    <p className="text-xs leading-5 text-muted-foreground"><time dateTime={result.submitted_at}>{formatDate(result.submitted_at)}</time></p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 @min-[25rem]:shrink-0">
                    <p className="text-sm font-semibold tabular-nums text-foreground">{result.earned_points}/{result.total_points} ({result.percentage}%)</p>
                    <Link href={`/workspace/assigned/${result.assignment_id}`} aria-label={`View result for ${result.assessment_title}`} className={detailLinkClass}>View result</Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm leading-5 text-muted-foreground">No released results are available yet. Results appear after grading and teacher release requirements are complete.</p>}
        </section>
      </div>
      <div className="grid min-w-0 items-start gap-3 @min-[51rem]:grid-cols-2">
        <PerformanceTrend results={summary.performance_trend} />
        <section aria-labelledby="student-skills-heading" className={panelClass}>
          <h3 id="student-skills-heading" className="font-semibold text-foreground">Skill Progress</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {summary.results_sampled > 0
              ? `Based on your ${summary.results_sampled} most recent released assessment${summary.results_sampled === 1 ? "" : "s"} (up to 20), not lifetime mastery.`
              : "Skill progress uses your most recent released assessments (up to 20), not lifetime mastery."}
          </p>
          {summary.skill_progress.length > 0 ? (
            <ul id="student-skills-list" className="mt-2 space-y-2.5">
              {(skillsExpanded ? summary.skill_progress : summary.skill_progress.slice(0, 5)).map((skill) => (
                <li key={skill.skill_id}>
                  <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-0.5 text-sm">
                    <h4 className="min-w-0 flex-1 font-medium text-foreground [overflow-wrap:anywhere]">{skill.skill_name}</h4>
                    <span className="shrink-0 font-semibold tabular-nums text-foreground">{skill.percentage}%</span>
                  </div>
                  <ScoreMeter label={`Performance for ${skill.skill_name}`} value={skill.percentage} />
                  <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{skill.earned} of {skill.possible} points · {skill.level}</p>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm leading-5 text-muted-foreground">No skill breakdown is available for the released results in this sample.</p>}
          {summary.skill_progress.length > 5 ? <Button type="button" variant="outline" className="mt-2 min-h-11" aria-expanded={skillsExpanded} aria-controls="student-skills-list" onClick={() => setSkillsExpanded((value) => !value)}>{skillsExpanded ? "Show less" : "Show more"}</Button> : null}
        </section>
      </div>
    </div>
  );
}
