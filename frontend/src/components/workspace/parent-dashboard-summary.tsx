"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ParentPerformanceTrend } from "@/components/workspace/parent-performance-trend";
import { loadParentDashboardSummary } from "@/lib/parent-portal/client";
import type { ParentDashboardSummary, UserIdentity } from "@/lib/parent-portal/types";
import { cn } from "@/lib/utils";

const panelClass = "min-w-0 rounded-2xl border border-[#d1deea] bg-card p-4 shadow-[0_2px_4px_rgba(15,23,42,0.03),0_12px_28px_-18px_rgba(15,23,42,0.16)] sm:p-5 dark:border-sky-900/50 dark:shadow-none";
const linkClass = "inline-flex min-h-11 items-center justify-center rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 shadow-xs outline-none transition-colors hover:border-sky-300 hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-200 dark:shadow-none dark:hover:bg-sky-950/60";

function learnerName(learner: UserIdentity): string {
  return [learner.first_name.trim(), learner.last_name.trim()].filter(Boolean).join(" ") || learner.username;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function summaryError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "This dashboard is available only to parents.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load your dashboard summary. Please try again.";
}

function ReportAccess() {
  return (
    <section aria-labelledby="parent-access-heading" className={cn(panelClass, "self-start border-sky-200 bg-linear-to-br from-sky-50 via-card to-card shadow-[0_3px_8px_rgba(15,23,42,0.04),0_18px_36px_-24px_rgba(12,74,110,0.3)] dark:border-sky-800/70 dark:from-sky-950/60 dark:via-card dark:to-card")}>
      <h2 id="parent-access-heading" className="text-xl font-semibold tracking-tight text-sky-950 dark:text-sky-100">Report Access</h2>
      <div data-primary-workflow-layout className="mt-3">
        <div data-workspace-tool data-primary-action="true">
          <p className="max-w-prose text-sm leading-6 text-muted-foreground">Request eligible reports and view approved reports. Teacher approval is required.</p>
          <Link href="/workspace/reports" className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl bg-sky-800 px-5 text-sm font-semibold text-white shadow-sm outline-none transition-colors hover:bg-sky-900 focus-visible:ring-3 focus-visible:ring-sky-500/40 dark:bg-sky-400 dark:text-slate-950 dark:shadow-none dark:hover:bg-sky-300">
            View reports
          </Link>
        </div>
      </div>
    </section>
  );
}

function ParentDashboardData() {
  const [summary, setSummary] = useState<ParentDashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);
  const [reportsExpanded, setReportsExpanded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const generation = ++generationRef.current;
    void loadParentDashboardSummary(controller.signal).then((result) => {
      if (controller.signal.aborted || generationRef.current !== generation) return;
      if (result.ok) {
        setSummary(result.data);
        setError(null);
      } else {
        setError(summaryError(result.status));
      }
    }).catch((reason: unknown) => {
      if (controller.signal.aborted || generationRef.current !== generation
        || (reason instanceof DOMException && reason.name === "AbortError")) return;
      setError(summaryError(0));
    });
    return () => controller.abort();
  }, [requestVersion]);

  return (
    <section data-parent-operational-dashboard aria-label="Parent operational dashboard" className="mt-6 grid items-start gap-4 lg:grid-cols-12">
      {summary !== null && !error ? (
        <section aria-labelledby="parent-overview-heading" className="min-w-0 lg:col-span-12">
          <h2 id="parent-overview-heading" className="mb-3 text-sm font-semibold tracking-wide text-sky-900 dark:text-sky-200">Report Overview</h2>
          <dl className="grid gap-px overflow-hidden rounded-2xl border border-[#c8d9e8] bg-[#d1deea] shadow-[0_2px_4px_rgba(15,23,42,0.03),0_16px_32px_-24px_rgba(15,23,42,0.2)] sm:grid-cols-3 dark:border-sky-900/60 dark:bg-sky-900/50 dark:shadow-none">
            {[
              ["Verified learners", summary.verified_learners_total],
              ["Pending requests", summary.pending_requests_total],
              ["Approved reports", summary.approved_reports_total],
            ].map(([label, count]) => (
              <div key={label} className={cn("min-w-0 bg-card p-4 sm:p-5", label === "Pending requests" && "bg-sky-50/80 dark:bg-sky-950/40")}>
                <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
                <dd className="mt-2 break-words text-4xl font-semibold tracking-[-0.04em] tabular-nums text-sky-950 dark:text-sky-100">{count}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : !error ? (
        <div role="status" aria-live="polite" className="min-w-0 lg:col-span-12">
          <span className="sr-only">Loading your Parent dashboard.</span>
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ) : null}
      <div data-parent-main-row className="grid min-w-0 items-start gap-4 lg:col-span-12 lg:grid-cols-12">
      <ParentPerformanceTrend />
      <div data-parent-attention-column className="grid min-w-0 gap-4 lg:col-span-5">
      {error ? (
        <section role="alert" aria-labelledby="parent-summary-error-heading" className="min-w-0 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
          <h2 id="parent-summary-error-heading" className="text-lg font-semibold">Dashboard summary unavailable</h2>
          <p className="mt-2 text-sm leading-6">{error}</p>
          <Button type="button" variant="outline" className="mt-4 min-h-11" onClick={() => {
            setSummary(null);
            setError(null);
            setRequestVersion((value) => value + 1);
          }}>Try again</Button>
        </section>
      ) : summary === null ? (
        <Skeleton className="h-28 rounded-2xl" />
      ) : (
        <>
          <section aria-labelledby="parent-pending-heading" className={cn(panelClass, summary.pending_requests.length > 0 && "border-sky-200/80 dark:border-sky-800/60")}>
            <h2 id="parent-pending-heading" className="text-lg font-semibold text-foreground">Pending Requests</h2>
            {summary.pending_requests.length > 0 ? (
              <ul className="mt-4 divide-y divide-sky-100 rounded-xl bg-sky-50/40 px-3 dark:divide-sky-900/50 dark:bg-sky-950/20">
                {summary.pending_requests.map((item) => (
                  <li key={item.request_id} className="grid min-w-0 gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-4">
                    <div className="min-w-0">
                      <h3 className="break-words text-base font-semibold leading-6 tracking-tight text-foreground">{item.assessment_title}</h3>
                      <div className="mt-1.5 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                        <p className="min-w-0 max-w-full break-words text-sm text-muted-foreground">{learnerName(item.learner)}</p>
                        <p className="max-w-full break-words text-xs leading-5 text-muted-foreground">Requested <time dateTime={item.created_at}>{formatDate(item.created_at)}</time></p>
                      </div>
                    </div>
                    <Link href={`/workspace/reports/${item.request_id}`} aria-label={`View request for ${learnerName(item.learner)}: ${item.assessment_title}`} className={`${linkClass} w-fit self-start`}>View request</Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No pending report requests.</p>}
            {summary.pending_requests_total > summary.pending_requests.length ? <p className="mt-3 text-xs text-muted-foreground">Showing the latest {summary.pending_requests.length} of {summary.pending_requests_total} pending requests.</p> : null}
          </section>
        </>
      )}
      <ReportAccess />
      </div>
      </div>
      {summary !== null && !error ? (
        <div data-parent-lower-row className="grid min-w-0 items-start gap-4 lg:col-span-12 lg:grid-cols-12">
          <section aria-labelledby="parent-approved-heading" className={cn(panelClass, "lg:col-span-7")}>
            <h2 id="parent-approved-heading" className="text-lg font-semibold tracking-tight text-foreground">Recent Approved Reports</h2>
            {summary.recent_approved_reports.length > 0 ? (
              <ul id="parent-approved-reports" className="mt-3 divide-y divide-slate-200 dark:divide-sky-900/60">
                {summary.recent_approved_reports.slice(0, reportsExpanded ? undefined : 3).map((item) => (
                  <li key={item.request_id} className="flex min-w-0 flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                    <div className="min-w-0">
                      <h3 className="break-words text-base font-semibold tracking-tight text-foreground">{item.assessment_title}</h3>
                      <p className="mt-1 break-words text-sm text-muted-foreground">{learnerName(item.learner)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Approved <time dateTime={item.reviewed_at}>{formatDate(item.reviewed_at)}</time></p>
                    </div>
                    <Link href={`/workspace/reports/${item.request_id}`} aria-label={`View report for ${learnerName(item.learner)}: ${item.assessment_title}`} className={`${linkClass} shrink-0`}>View report</Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No approved reports are available yet.</p>}
            {summary.recent_approved_reports.length > 3 ? <Button type="button" variant="outline" className="mt-3 min-h-11" aria-expanded={reportsExpanded} aria-controls="parent-approved-reports" onClick={() => setReportsExpanded((value) => !value)}>{reportsExpanded ? "Show fewer reports" : "Show more reports"}</Button> : null}
            {summary.approved_reports_total > (reportsExpanded ? summary.recent_approved_reports.length : Math.min(3, summary.recent_approved_reports.length)) ? <p className="mt-3 text-xs text-muted-foreground">Showing the latest {reportsExpanded ? summary.recent_approved_reports.length : Math.min(3, summary.recent_approved_reports.length)} of {summary.approved_reports_total} approved reports.</p> : null}
          </section>
          <section aria-labelledby="parent-learners-heading" className={cn(panelClass, "bg-slate-50/70 lg:col-span-5 dark:bg-card")}>
            <h2 id="parent-learners-heading" className="text-lg font-semibold text-foreground">Verified Learners</h2>
            {summary.verified_learners.length > 0 ? (
              <ul className="mt-3 divide-y divide-border">
                {summary.verified_learners.map((learner) => (
                  <li key={learner.id} className="min-w-0 py-3 first:pt-0 last:pb-0">
                    <h3 className="break-words text-sm font-semibold text-foreground">{learnerName(learner)}</h3>
                    <p className="mt-1 break-words text-xs text-muted-foreground">@{learner.username}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No verified linked learner is connected to your account yet. Contact your school administrator to arrange a verified link.</p>}
            {summary.verified_learners_total > summary.verified_learners.length ? <p className="mt-3 text-xs text-muted-foreground">Showing {summary.verified_learners.length} of {summary.verified_learners_total} verified learners.</p> : null}
          </section>
        </div>
      ) : !error ? (
        <><Skeleton className="h-40 rounded-2xl lg:col-span-5" /><Skeleton className="h-40 rounded-2xl lg:col-span-7" /></>
      ) : null}
    </section>
  );
}

export function ParentDashboardSummaryPanel() {
  const { user } = useAuth();
  if (user?.role !== "PARENT") return null;
  return <ParentDashboardData key={user.id} />;
}
