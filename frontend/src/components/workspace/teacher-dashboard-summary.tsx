"use client";

import {
  ArrowRight,
  ClipboardCheck,
  FilePlus2,
  Inbox,
  RotateCw,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadTeacherDashboardSummary } from "@/lib/assessments/client";
import type {
  TeacherDashboardActiveAssessment,
  TeacherDashboardAnalyticsSummary,
  TeacherDashboardActivitySummary,
  TeacherDashboardExpandedSummary,
  TeacherDashboardSkillPerformance,
  TeacherDashboardSummary,
} from "@/lib/assessments/types";

const actionLinkClass =
  "group flex min-h-16 items-center gap-3 rounded-xl border border-[#d1deea] bg-white p-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_rgba(15,23,42,0.05)] outline-none transition hover:border-[#aebfd0] hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/35 dark:border-sky-900/60 dark:bg-sky-950/25 dark:shadow-none dark:hover:border-sky-700 dark:hover:bg-sky-950/45";

function summaryError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "This summary is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your dashboard summary. Please try again.";
}

function TeacherDashboardSummarySkeleton() {
  return (
    <section
      data-teacher-operational-dashboard
      aria-label="Teacher operational dashboard"
      className="mt-6 grid items-start gap-5 lg:grid-cols-12"
    >
      <div
        role="status"
        aria-live="polite"
        data-dashboard-loading-skeleton
        className="min-h-72 lg:col-span-7"
      >
        <span className="sr-only">Loading your operational dashboard.</span>
        <Skeleton className="h-full min-h-72 rounded-2xl" />
      </div>
      <QuickActions reviewHref="/workspace/assessments" className="lg:col-span-5" />
      <Skeleton
        data-dashboard-loading-skeleton
        className="min-h-64 rounded-2xl lg:col-span-12 xl:col-span-9"
      />
      <Skeleton
        data-dashboard-loading-skeleton
        className="min-h-36 self-start rounded-2xl lg:col-span-12 xl:col-span-3"
      />
    </section>
  );
}

function QuickActions({ reviewHref, className = "" }: { reviewHref: string; className?: string }) {
  const actions = [
    {
      label: "Create assessment",
      detail: "Start a new assessment draft.",
      href: "/workspace/assessments/new",
      icon: FilePlus2,
      primary: true,
    },
    {
      label: "Assign assessment",
      detail: "Choose learners for published work.",
      href: "/workspace/assessments/assign",
      icon: UsersRound,
      primary: false,
    },
    {
      label: "Review responses",
      detail: "Open responses that need grading.",
      href: reviewHref,
      icon: ClipboardCheck,
      primary: false,
    },
    {
      label: "Review Parent requests",
      detail: "Check report-access requests.",
      href: "/workspace/parent-requests",
      icon: Inbox,
      primary: false,
    },
  ] as const;

  return (
    <section
      aria-labelledby="teacher-quick-actions-heading"
      data-quick-actions
      className={"@container min-w-0 rounded-2xl border border-[#bdcddd] bg-[#f7fafd] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_rgba(15,23,42,0.06)] sm:p-6 dark:border-sky-900/60 dark:bg-sky-950/20 dark:shadow-none " + className}
    >
      <p className="text-xs font-semibold tracking-[0.14em] text-sky-800 uppercase dark:text-sky-300">
        Shortcuts
      </p>
      <h2
        id="teacher-quick-actions-heading"
        className="mt-1 text-xl font-semibold tracking-tight text-foreground"
      >
        Quick actions
      </h2>
      <nav
        aria-label="Teacher dashboard quick actions"
        className="mt-4 grid gap-3 @min-[28rem]:grid-cols-2"
      >
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.label}
              href={action.href}
              aria-label={action.label}
              data-primary-action={action.primary ? "true" : undefined}
              className={actionLinkClass}
            >
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                  action.primary
                    ? "bg-sky-900 text-white dark:bg-sky-400 dark:text-sky-950"
                    : "bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200"
                }`}
              >
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">
                  {action.label}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                  {action.detail}
                </span>
              </span>
              <ArrowRight
                aria-hidden="true"
                className="size-4 shrink-0 text-sky-700 transition-transform group-hover:translate-x-0.5 dark:text-sky-300"
              />
            </Link>
          );
        })}
      </nav>
    </section>
  );
}

function hasExpandedOperationalData(
  summary: TeacherDashboardSummary,
): summary is TeacherDashboardExpandedSummary {
  return "responses_needing_review" in summary;
}

function AttentionPanel({ summary }: { summary: TeacherDashboardSummary }) {
  const hasExpandedData = hasExpandedOperationalData(summary);
  const hasAttention =
    (hasExpandedData &&
      (summary.responses_needing_review > 0 ||
        summary.parent_requests_pending > 0)) ||
    summary.recommendations_pending > 0;

  return (
    <section
      aria-labelledby="teacher-needs-attention-heading"
      data-needs-attention
      className="relative overflow-hidden rounded-2xl border border-[#0b4569] bg-[#073452] p-5 text-white shadow-[0_2px_4px_rgba(8,47,73,0.14),0_18px_42px_rgba(8,47,73,0.18)] sm:p-6 dark:border-sky-700 dark:bg-sky-950"
    >
      <div
        aria-hidden="true"
        className="absolute -top-24 -right-20 size-64 rounded-full bg-sky-400/10"
      />
      <div className="relative">
        <p className="text-xs font-semibold tracking-[0.14em] text-sky-200 uppercase">
          Review priorities
        </p>
        <h2
          id="teacher-needs-attention-heading"
          className="mt-1 text-2xl font-semibold tracking-tight"
        >
          Needs attention
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-sky-100/80">
          Start with work that is waiting for a Teacher decision.
        </p>

        {!hasExpandedData ? (
          <div className="mt-6 space-y-3">
            <dl className="grid gap-3 sm:max-w-xs">
              <div className="rounded-xl bg-sky-800/65 p-4 ring-1 ring-white/20">
                <dt className="text-xs leading-5 text-sky-100">
                  Recommendations awaiting review
                </dt>
                <dd className="mt-2 text-4xl font-semibold tracking-[-0.04em]">
                  {summary.recommendations_pending}
                </dd>
              </div>
            </dl>
            <p role="status" className="text-sm leading-6 text-sky-100/80">
              Expanded operational activity is temporarily unavailable. Review
              counts and grading priorities will appear when dashboard services
              finish updating.
            </p>
          </div>
        ) : hasAttention ? (
          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-sky-800/65 p-4 ring-1 ring-white/20">
              <dt className="text-xs leading-5 text-sky-100">
                Responses needing review
              </dt>
              <dd className="mt-2 text-4xl font-semibold tracking-[-0.04em]">
                {summary.responses_needing_review}
              </dd>
            </div>
            <div className="rounded-xl bg-sky-800/65 p-4 ring-1 ring-white/20">
              <dt className="text-xs leading-5 text-sky-100">
                Parent requests pending review
              </dt>
              <dd className="mt-2 text-4xl font-semibold tracking-[-0.04em]">
                {summary.parent_requests_pending}
              </dd>
            </div>
            <div className="rounded-xl bg-sky-800/65 p-4 ring-1 ring-white/20">
              <dt className="text-xs leading-5 text-sky-100">
                Recommendations awaiting review
              </dt>
              <dd className="mt-2 text-4xl font-semibold tracking-[-0.04em]">
                {summary.recommendations_pending}
              </dd>
            </div>
          </dl>
        ) : (
          <div className="mt-6 rounded-xl bg-sky-800/55 p-5 ring-1 ring-white/20">
            <p className="font-semibold">You&apos;re all caught up.</p>
            <p className="mt-1 text-sm leading-6 text-sky-100/80">
              No responses, recommendations, or Parent requests currently need
              review.
            </p>
          </div>
        )}

        {hasExpandedData && summary.grading_attention.length > 0 ? (
          <div className="mt-4 border-t border-white/15 pt-4">
            <h3 className="text-sm font-semibold text-sky-50">
              Grading queue
            </h3>
            <ul className="mt-3 space-y-2">
              {summary.grading_attention.map((item) => (
                <li key={item.assessment_id}>
                  <Link
                    href={`/workspace/assessments/assign/${item.assessment_id}/results`}
                    aria-label={`Review ${item.assessment_title}: ${item.responses_needing_review} responses need review`}
                    className="group flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 outline-none transition hover:bg-white/8 focus-visible:ring-3 focus-visible:ring-sky-300/50"
                  >
                    <span className="min-w-0 flex-1 break-words text-sm font-medium text-white">
                      {item.assessment_title}
                    </span>
                    <Badge
                      variant="outline"
                      className="border-white/25 text-sky-100"
                    >
                      {item.assessment_status === "PUBLISHED"
                        ? "Published"
                        : "Closed"}
                    </Badge>
                    <span className="text-sm tabular-nums text-sky-100">
                      {item.responses_needing_review}
                    </span>
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-sky-200 transition-transform group-hover:translate-x-0.5"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {summary.recommendations_pending > 0 ? (
          <Link
            href="/workspace/assessments"
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-sky-100 outline-none transition hover:bg-white/8 hover:text-white focus-visible:ring-3 focus-visible:ring-sky-300/50"
          >
            Find recommendation reviews in assessments
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}

      </div>
    </section>
  );
}

function SubmissionCoverage({
  assessment,
}: {
  assessment: TeacherDashboardActiveAssessment;
}) {
  const hasAssignments = assessment.assigned_students > 0;
  const percentage = hasAssignments
    ? Math.round(
        (assessment.submitted_students / assessment.assigned_students) * 100,
      )
    : null;

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <p className="font-medium text-foreground">
          {hasAssignments
            ? `${assessment.submitted_students} of ${assessment.assigned_students} learners submitted at least once`
            : "No learners assigned yet"}
        </p>
        {percentage !== null ? (
          <span className="text-xs font-semibold tabular-nums text-sky-800 dark:text-sky-300">
            {percentage}%
          </span>
        ) : null}
      </div>
      {percentage !== null ? (
        <div
          role="progressbar"
          aria-label={`Submission coverage for ${assessment.title}`}
          aria-valuemin={0}
          aria-valuemax={assessment.assigned_students}
          aria-valuenow={assessment.submitted_students}
          aria-valuetext={`${assessment.submitted_students} of ${assessment.assigned_students} learners submitted at least once`}
          className="mt-3 h-2 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-950"
        >
          <div
            className="h-full rounded-full bg-sky-700 transition-[width] motion-reduce:transition-none dark:bg-sky-400"
            style={{ width: `${percentage}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

function ActiveAssessments({ summary }: { summary: TeacherDashboardSummary }) {
  const hasExpandedData = hasExpandedOperationalData(summary);

  return (
    <section
      aria-labelledby="teacher-active-assessments-heading"
      data-active-assessments
      className="@container rounded-2xl border border-[#bdcddd] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_rgba(15,23,42,0.06)] sm:p-6 dark:border-sky-900/60 dark:bg-card dark:shadow-none"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-[0.14em] text-sky-800 uppercase dark:text-sky-300">
            Published work
          </p>
          <h2
            id="teacher-active-assessments-heading"
            className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
          >
            Active assessments
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Submission progress counts learners who submitted at least once,
            including completed retake histories.
          </p>
        </div>
        <Link
          href="/workspace/assessments"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-sky-800 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-300 dark:hover:bg-sky-950/40"
        >
          View all assessments
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>

      {!hasExpandedData ? (
        <div className="mt-5 rounded-xl border border-dashed border-[#bdcddd] bg-[#f7fafd] px-5 py-8 text-center dark:border-sky-800 dark:bg-sky-950/20">
          <p role="status" className="font-semibold text-foreground">
            Active assessment previews are temporarily unavailable.
          </p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Use View all assessments to continue managing published work.
          </p>
        </div>
      ) : summary.active_assessments.length > 0 ? (
        <ul className="mt-5 divide-y divide-[#d1deea] dark:divide-sky-900/60">
          {summary.active_assessments.map((assessment) => {
            const context = [
              assessment.subject.trim(),
              assessment.grade_level.trim(),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={assessment.assessment_id}
                className="py-3 first:pt-0 last:pb-0"
              >
                <article className="grid min-w-0 gap-3 @min-[38rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto] @min-[38rem]:items-center @min-[38rem]:gap-4">
                  <div className="min-w-0">
                    <h3 className="break-words [overflow-wrap:anywhere] text-base font-semibold text-foreground">
                      {assessment.title}
                    </h3>
                    {context ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {context}
                      </p>
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <SubmissionCoverage assessment={assessment} />
                    {assessment.responses_needing_review > 0 ? (
                      <p className="mt-2 text-sm font-medium text-amber-800 dark:text-amber-300">
                        {assessment.responses_needing_review}{" "}
                        {assessment.responses_needing_review === 1
                          ? "response needs"
                          : "responses need"}{" "}
                        Teacher review
                      </p>
                    ) : null}
                  </div>
                  <div className="flex @min-[38rem]:justify-end">
                    <Link
                      href={`/workspace/assessments/assign/${assessment.assessment_id}/results`}
                      aria-label={`View results for ${assessment.title}`}
                      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[#c5d5e3] bg-[#f7fafd] px-3 text-sm font-semibold text-sky-800 outline-none transition hover:border-sky-300 hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-300 dark:hover:bg-sky-950/50"
                    >
                      View results
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-5 rounded-xl border border-dashed border-[#bdcddd] bg-[#f7fafd] px-5 py-8 text-center dark:border-sky-800 dark:bg-sky-950/20">
          <p className="font-semibold text-foreground">
            No active assessments
          </p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Published assessments will appear here with learner submission
            coverage.
          </p>
        </div>
      )}
    </section>
  );
}

function OperationalMetrics({ summary }: { summary: TeacherDashboardSummary }) {
  const metrics = [
    ["Assessments", summary.assessments_total],
    ["Published", summary.assessments_published],
    ["Drafts", summary.assessments_draft],
    ["Learner assignments", summary.assignments_total],
    ["Submitted results", summary.submissions_total],
  ] as const;

  return (
    <section
      aria-labelledby="teacher-operational-metrics-heading"
      data-operational-metrics
      className="self-start rounded-2xl border border-[#bdcddd] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.05)] sm:p-6 dark:border-sky-900/60 dark:bg-card dark:shadow-none"
    >
      <p className="text-xs font-semibold tracking-[0.14em] text-sky-800 uppercase dark:text-sky-300">
        At a glance
      </p>
      <h2
        id="teacher-operational-metrics-heading"
        className="mt-1 text-xl font-semibold tracking-tight text-foreground"
      >
        Operational metrics
      </h2>
      <dl className="mt-5 divide-y divide-[#d1deea] overflow-hidden rounded-xl border border-[#d1deea] dark:divide-sky-900/60 dark:border-sky-900/60">
        {metrics.map(([label, value]) => (
          <div
            key={label}
            className="flex items-center justify-between gap-4 bg-[#f7fafd] px-4 py-2.5 dark:bg-sky-950/25"
          >
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums text-foreground">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 border-t border-sky-100 pt-3 text-xs leading-5 text-muted-foreground dark:border-sky-900/50">
        Counts reflect your current assessment workspace. Actionable review
        totals appear above.
      </p>
    </section>
  );
}

const analyticsPanelClass =
  "min-w-0 self-start rounded-2xl border border-[#bdcddd] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.05)] sm:p-6 dark:border-sky-900/60 dark:bg-card dark:shadow-none";
const analyticsLinkClass =
  "inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-sky-800 outline-none hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-300 dark:hover:bg-sky-950/40";
const analyticsDateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function analyticsDate(value: string) {
  return analyticsDateFormatter.format(new Date(value));
}

function hasAnalyticsData(summary: TeacherDashboardSummary): summary is TeacherDashboardAnalyticsSummary {
  return "performance_trend" in summary;
}

function PerformanceTrends({ summary }: { summary: TeacherDashboardAnalyticsSummary }) {
  const fillId = useId();
  const results = summary.performance_trend;
  const points = results.map((item, index) => ({
    x: 16 + (index / Math.max(1, results.length - 1)) * 568,
    y: 136 - item.percentage * 1.2,
  }));
  const plottedLine = points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <section aria-labelledby="teacher-performance-trends-heading" className={analyticsPanelClass}>
      <h3 id="teacher-performance-trends-heading" className="text-xl font-semibold tracking-tight text-foreground">Performance trends</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Official result percentages, oldest to newest.</p>
      {results.length >= 2 ? (
        <>
          <div className="mt-5 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-2">
            <div aria-hidden="true" className="flex flex-col justify-between py-2 text-xs text-muted-foreground">
              <span>100%</span><span>50%</span><span>0%</span>
            </div>
          <svg viewBox="0 0 600 160" role="img"
            aria-label={`Official result percentages in chronological order: ${results.map((item) => `${item.percentage}%`).join(", ")}.`}
            className="block max-h-40 w-full text-sky-700 dark:text-sky-400">
            {[0, 50, 100].map((value) => (
              <g key={value}>
                <line x1="16" x2="584" y1={136 - value * 1.2} y2={136 - value * 1.2} className="stroke-slate-200 dark:stroke-slate-800" />
              </g>
            ))}
            <defs>
              <linearGradient id={fillId} x1="0" x2="0" y1="16" y2="136" gradientUnits="userSpaceOnUse">
                <stop stopColor="currentColor" stopOpacity="1" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon aria-hidden="true" points={`16,136 ${plottedLine} 584,136`} fill={`url(#${fillId})`}
              className="opacity-25 dark:opacity-30" />
            <polyline points={plottedLine}
              fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            {points.map(({ x, y }, index) => <circle key={results[index].submission_id} cx={x} cy={y} r="3" fill="currentColor" />)}
          </svg>
          </div>
          <p className="flex justify-between gap-4 text-xs text-muted-foreground"><span>Oldest result</span><span>Newest result</span></p>
          <details className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
            <summary className="min-h-11 cursor-pointer rounded-lg py-3 text-sm font-semibold text-sky-800 outline-none focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-300">View sampled results ({results.length})</summary>
            <ol aria-label="Sampled results, oldest to newest" className="divide-y divide-slate-200 dark:divide-slate-800">
              {results.map((item, index) => (
                <li key={item.submission_id} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-foreground">{item.assessment_title}</p>
                    <time dateTime={item.submitted_at} className="mt-1 block text-xs text-muted-foreground">{analyticsDate(item.submitted_at)}</time>
                    <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">{item.percentage}%</p>
                  </div>
                  <Link href={`/workspace/assessments/assign/${item.assessment_id}/results/${item.assignment_id}?submissionId=${item.submission_id}`}
                    aria-label={`View sampled result ${index + 1} for ${item.assessment_title}`}
                    className={`${analyticsLinkClass} w-fit`}>View result</Link>
                </li>
              ))}
            </ol>
          </details>
        </>
      ) : (
        <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-muted-foreground dark:bg-sky-950/20">
          {summary.results_sampled === 0 ? "No scored results are available for this sample yet." : "At least two sampled scored results are needed to show a trend."}
        </p>
      )}
    </section>
  );
}

function SkillPerformanceItems({ skills }: { skills: TeacherDashboardSkillPerformance[] }) {
  return (
    <ul className="divide-y divide-slate-200 dark:divide-slate-800">
      {skills.map((skill) => (
        <li key={skill.skill_id} className="min-w-0 py-3">
          <p className="break-words [overflow-wrap:anywhere] text-sm font-semibold text-foreground">{skill.skill_name}</p>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <p className="tabular-nums text-muted-foreground">{skill.earned}/{skill.possible} points · {skill.percentage}%</p>
            <span className="text-xs font-medium text-foreground">{skill.level}</span>
          </div>
          <div role="meter" aria-label={`Sampled performance for ${skill.skill_name}`} aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={skill.percentage} aria-valuetext={`${skill.earned} of ${skill.possible} points, ${skill.percentage}%, ${skill.level}`}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-950">
            <div className="h-full rounded-full bg-sky-700 dark:bg-sky-400" style={{ width: `${skill.percentage}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function TeacherAnalytics({ summary }: { summary: TeacherDashboardAnalyticsSummary }) {
  const activityLabels = { SUBMITTED: "Submitted", SCORED: "Scored", RESULT_PUBLISHED: "Result published" };
  const hasEvents = (value: TeacherDashboardAnalyticsSummary): value is TeacherDashboardActivitySummary => "activity_events" in value;
  const events = hasEvents(summary) ? summary.activity_events : null;
  const eventLabels = { SUBMISSION_RECEIVED: "Submission received", PARENT_REPORT_APPROVED: "Parent report approved", PARENT_REPORT_REJECTED: "Parent report rejected" };
  const activityRows = events !== null ? events.map((item) => {
    const receipt = item.event_type === "SUBMISSION_RECEIVED";
    return {
      key: `${item.event_type}:${item.source_id}`, title: item.assessment_title,
      label: eventLabels[item.event_type], at: item.occurred_at,
      status: receipt ? `Current status: ${activityLabels[item.submission_status]}` : null,
      href: receipt ? `/workspace/assessments/assign/${item.assessment_id}/results` : `/workspace/parent-requests/${item.source_id}`,
      action: receipt ? "View assessment results" : "View request",
      accessibleAction: receipt ? `View assessment results for ${item.assessment_title}, submission ${item.source_id}` : `View Parent request ${item.source_id} for ${item.assessment_title}`,
    };
  }) : summary.recent_activity.map((item) => ({
    key: `SUBMISSION_RECEIVED:${item.submission_id}`, title: item.assessment_title,
    label: activityLabels[item.status], at: item.submitted_at, status: null,
    href: `/workspace/assessments/assign/${item.assessment_id}/results`, action: "View assessment results",
    accessibleAction: `View assessment results for ${item.assessment_title}, submission ${item.submission_id}`,
  }));
  return (
    <section aria-labelledby="teacher-analytics-heading" className="min-w-0 border-t border-[#d1deea] pt-5 dark:border-sky-900/60">
      <h2 id="teacher-analytics-heading" className="text-xl font-semibold tracking-tight text-foreground">Recent assessment insights</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
        {summary.results_sampled} official scored {summary.results_sampled === 1 ? "result" : "results"} sampled across your assessments.
        {" "}These figures describe this recent sample, not lifetime mastery or individual learner progress.
      </p>
      <div className="mt-4 grid min-w-0 items-start gap-4 md:grid-cols-2 2xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.25fr)]">
        <PerformanceTrends summary={summary} />
        <section aria-labelledby="teacher-skill-performance-heading" className={analyticsPanelClass}>
          <h3 id="teacher-skill-performance-heading" className="text-xl font-semibold tracking-tight text-foreground">Skill performance</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Active skills ranked by possible points in the same result sample.</p>
          {summary.skill_performance.length > 0 ? (
            <div className="mt-2">
              <SkillPerformanceItems skills={summary.skill_performance.slice(0, 5)} />
              {summary.skill_performance.length > 5 ? (
                <details className="border-t border-slate-200 dark:border-slate-800">
                  <summary className="min-h-11 cursor-pointer rounded-lg py-3 text-sm font-semibold text-sky-800 outline-none focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-300">Show {summary.skill_performance.length - 5} more skills</summary>
                  <SkillPerformanceItems skills={summary.skill_performance.slice(5)} />
                </details>
              ) : null}
            </div>
          ) : <p className="mt-5 text-sm leading-6 text-muted-foreground">{summary.results_sampled === 0 ? "Skill performance will appear when scored results are available for this sample." : "No active tagged skills in this sample."}</p>}
        </section>
        <section aria-labelledby="teacher-recent-activity-heading" className={`${analyticsPanelClass} @container md:col-span-2 2xl:col-span-1`}>
          <h3 id="teacher-recent-activity-heading" className="text-xl font-semibold tracking-tight text-foreground">Recent activity</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{events !== null
            ? "Recent submission receipts and Parent report decisions, newest first. Dates show when each event occurred."
            : "Latest submissions across your assessments, newest first. Dates show when each submission was made."}</p>
          {activityRows.length > 0 ? (
            <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {activityRows.map((item) => (
                <li key={item.key} className="grid min-w-0 gap-2 py-3 @min-[31rem]:grid-cols-[minmax(0,1fr)_auto] @min-[31rem]:items-center">
                  <div className="min-w-0">
                    <p className="break-words [overflow-wrap:anywhere] text-sm font-semibold text-foreground">{item.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-xs font-medium text-sky-800 dark:text-sky-300">{item.label}</span>
                      <time dateTime={item.at} className="text-xs text-muted-foreground">{analyticsDate(item.at)}</time>
                    </div>
                    {item.status ? <p className="mt-1 text-xs text-muted-foreground">{item.status}</p> : null}
                  </div>
                  <Link href={item.href} aria-label={item.accessibleAction}
                    className={`${analyticsLinkClass} w-fit`}>{item.action}</Link>
                </li>
              ))}
            </ul>
          ) : <p className="mt-5 text-sm leading-6 text-muted-foreground">{events !== null ? "No recent submissions or report decisions." : "No submissions yet."}</p>}
        </section>
      </div>
    </section>
  );
}

export function TeacherDashboardSummaryPanel() {
  const [summary, setSummary] = useState<TeacherDashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadTeacherDashboardSummary(controller.signal)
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
      <section
        data-teacher-operational-dashboard
        aria-label="Teacher operational dashboard"
        className="mt-6 grid gap-4 lg:grid-cols-12"
      >
        <section
          id="teacher-dashboard-summary-error"
          role="alert"
          tabIndex={-1}
          className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 lg:col-span-7 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <h2 className="text-lg font-semibold">
            Dashboard summary unavailable
          </h2>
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
        </section>
        <QuickActions reviewHref="/workspace/assessments" className="lg:col-span-5" />
      </section>
    );
  }

  if (summary === null) return <TeacherDashboardSummarySkeleton />;

  const firstAttention = hasExpandedOperationalData(summary)
    ? summary.grading_attention[0]
    : undefined;
  const reviewHref = firstAttention
    ? `/workspace/assessments/assign/${firstAttention.assessment_id}/results`
    : "/workspace/assessments";

  return (
    <section
      data-teacher-operational-dashboard
      aria-label="Teacher operational dashboard"
      className="mt-5 grid min-w-0 gap-4"
    >
      <div data-teacher-bento className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid min-w-0 gap-4">
          <AttentionPanel summary={summary} />
          <ActiveAssessments summary={summary} />
        </div>
        <div className="grid min-w-0 gap-4">
          <QuickActions reviewHref={reviewHref} />
          <OperationalMetrics summary={summary} />
        </div>
      </div>
      {hasAnalyticsData(summary) ? <TeacherAnalytics summary={summary} /> : null}
    </section>
  );
}
