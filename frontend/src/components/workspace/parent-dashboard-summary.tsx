"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadParentDashboardSummary } from "@/lib/parent-portal/client";
import type { ParentDashboardSummary, UserIdentity } from "@/lib/parent-portal/types";

const panelClass = "min-w-0 rounded-2xl border border-[#d1deea] bg-card p-4 shadow-[0_2px_4px_rgba(15,23,42,0.03),0_12px_28px_-18px_rgba(15,23,42,0.16)] sm:p-5 dark:border-sky-900/50 dark:shadow-none";
const linkClass = "inline-flex min-h-11 items-center justify-center rounded-xl border border-sky-200 px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/40";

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
    <section aria-labelledby="parent-access-heading" className={`${panelClass} lg:col-span-5`}>
      <h2 id="parent-access-heading" className="text-lg font-semibold text-foreground">Report Access</h2>
      <div data-primary-workflow-layout className="mt-3">
        <div data-workspace-tool data-primary-action="true">
          <p className="max-w-prose text-sm leading-6 text-muted-foreground">Request reports for eligible learner results and review teacher-approved reports.</p>
          <p className="mt-2 max-w-prose text-sm leading-6 text-muted-foreground">A verified link does not grant access to all academic records. Report access requires teacher approval.</p>
          <Link href="/workspace/reports" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-sky-800 px-5 text-sm font-semibold text-white outline-none transition hover:bg-sky-900 focus-visible:ring-3 focus-visible:ring-sky-500/40 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300">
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
    <section data-parent-operational-dashboard aria-label="Parent operational dashboard" className="mt-8 grid items-start gap-5 lg:grid-cols-12">
      {error ? (
        <section role="alert" aria-labelledby="parent-summary-error-heading" className="min-w-0 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900 lg:col-span-7 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
          <h2 id="parent-summary-error-heading" className="text-lg font-semibold">Dashboard summary unavailable</h2>
          <p className="mt-2 text-sm leading-6">{error}</p>
          <Button type="button" variant="outline" className="mt-4 min-h-11" onClick={() => {
            setSummary(null);
            setError(null);
            setRequestVersion((value) => value + 1);
          }}>Try again</Button>
        </section>
      ) : summary === null ? (
        <>
          <div role="status" aria-live="polite" className="min-w-0 lg:col-span-12">
            <span className="sr-only">Loading your Parent dashboard.</span>
            <Skeleton className="h-28 rounded-2xl" />
          </div>
          <Skeleton className="h-48 rounded-2xl lg:col-span-7" />
        </>
      ) : (
        <>
          <section aria-labelledby="parent-overview-heading" className="min-w-0 lg:col-span-12">
            <h2 id="parent-overview-heading" className="mb-3 text-sm font-semibold text-muted-foreground">Report Overview</h2>
            <dl className="grid gap-px overflow-hidden rounded-2xl border border-[#d1deea] bg-[#d1deea] sm:grid-cols-3 dark:border-sky-900/50 dark:bg-sky-900/50">
              {[
                ["Verified learners", summary.verified_learners_total],
                ["Pending requests", summary.pending_requests_total],
                ["Approved reports", summary.approved_reports_total],
              ].map(([label, count]) => (
                <div key={label} className="min-w-0 bg-card p-4 sm:p-5">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="mt-2 break-words text-3xl font-semibold tracking-tight tabular-nums text-foreground">{count}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-labelledby="parent-pending-heading" className={`${panelClass} lg:col-span-7`}>
            <h2 id="parent-pending-heading" className="text-lg font-semibold text-foreground">Pending Requests</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Report requests awaiting teacher review. Report contents are not available before approval.</p>
            {summary.pending_requests.length > 0 ? (
              <ul className="mt-3 divide-y divide-border">
                {summary.pending_requests.map((item) => (
                  <li key={item.request_id} className="flex min-w-0 flex-col gap-3 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-semibold text-foreground">{item.assessment_title}</h3>
                      <p className="mt-1 break-words text-sm text-muted-foreground">{learnerName(item.learner)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Requested <time dateTime={item.created_at}>{formatDate(item.created_at)}</time></p>
                    </div>
                    <Link href={`/workspace/reports/${item.request_id}`} aria-label={`View request for ${learnerName(item.learner)}: ${item.assessment_title}`} className={`${linkClass} shrink-0`}>View request</Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No pending report requests.</p>}
            {summary.pending_requests_total > summary.pending_requests.length ? <p className="mt-3 text-xs text-muted-foreground">Showing the latest {summary.pending_requests.length} of {summary.pending_requests_total} pending requests.</p> : null}
          </section>
        </>
      )}
      <ReportAccess />
      {summary !== null && !error ? (
        <>
          <section aria-labelledby="parent-learners-heading" className={`${panelClass} lg:col-span-5`}>
            <h2 id="parent-learners-heading" className="text-lg font-semibold text-foreground">Verified Learners</h2>
            {summary.verified_learners.length > 0 ? (
              <ul className="mt-3 divide-y divide-border">
                {summary.verified_learners.map((learner) => (
                  <li key={learner.id} className="min-w-0 py-3 last:pb-0">
                    <h3 className="break-words text-sm font-semibold text-foreground">{learnerName(learner)}</h3>
                    <p className="mt-1 break-words text-xs text-muted-foreground">@{learner.username}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No verified linked learner is connected to your account yet. Contact your school administrator to arrange a verified link.</p>}
            {summary.verified_learners_total > summary.verified_learners.length ? <p className="mt-3 text-xs text-muted-foreground">Showing {summary.verified_learners.length} of {summary.verified_learners_total} verified learners.</p> : null}
          </section>
          <section aria-labelledby="parent-approved-heading" className={`${panelClass} lg:col-span-7`}>
            <h2 id="parent-approved-heading" className="text-lg font-semibold text-foreground">Recent Approved Reports</h2>
            {summary.recent_approved_reports.length > 0 ? (
              <ul className="mt-3 divide-y divide-border">
                {summary.recent_approved_reports.map((item) => (
                  <li key={item.request_id} className="flex min-w-0 flex-col gap-3 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-semibold text-foreground">{item.assessment_title}</h3>
                      <p className="mt-1 break-words text-sm text-muted-foreground">{learnerName(item.learner)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Approved <time dateTime={item.reviewed_at}>{formatDate(item.reviewed_at)}</time></p>
                    </div>
                    <Link href={`/workspace/reports/${item.request_id}`} aria-label={`View report for ${learnerName(item.learner)}: ${item.assessment_title}`} className={`${linkClass} shrink-0`}>View report</Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">No approved reports are available yet.</p>}
            {summary.approved_reports_total > summary.recent_approved_reports.length ? <p className="mt-3 text-xs text-muted-foreground">Showing the latest {summary.recent_approved_reports.length} of {summary.approved_reports_total} approved reports.</p> : null}
          </section>
        </>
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
