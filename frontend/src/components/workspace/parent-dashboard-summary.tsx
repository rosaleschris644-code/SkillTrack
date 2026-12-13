"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ParentPerformanceChart } from "@/components/workspace/parent-performance-trend";
import { loadLinkedStudents, loadParentLearnerDashboard } from "@/lib/parent-portal/client";
import type { ParentLearnerDashboard, UserIdentity } from "@/lib/parent-portal/types";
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
  if (status === 403) return "Your account does not have permission to access this dashboard.";
  if (status === 404) return "This learner is unavailable or your access has changed.";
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
  const [learners, setLearners] = useState<UserIdentity[] | null>(null);
  const [selectedId, setSelectedId] = useState<number>();
  const [error, setError] = useState<number | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void loadLinkedStudents(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) { setError(result.status); return; }
      if (result.data.some(({ id }) => !Number.isSafeInteger(id) || id < 1)
        || new Set(result.data.map(({ id }) => id)).size !== result.data.length) { setError(502); return; }
      setLearners(result.data);
      setSelectedId(result.data[0]?.id);
    }).catch(() => { if (!controller.signal.aborted) setError(0); });
    return () => controller.abort();
  }, [requestVersion]);
  const selected = learners?.find(({ id }) => id === selectedId);
  function refreshLearners() {
    setLearners(null);
    setSelectedId(undefined);
    setError(null);
    setRequestVersion((value) => value + 1);
  }
  return (
    <section data-parent-operational-dashboard aria-label="Parent operational dashboard" className="mt-6 grid min-w-0 gap-4">
      {error !== null ? <DashboardError status={error} retry={refreshLearners} /> : learners === null ? (
        <DashboardLoading label="Loading verified learners." />
      ) : selected ? (
        <>
          {learners.length > 1 ? (
            <div>
              <label htmlFor="parent-dashboard-learner" className="block text-sm font-medium">Learner</label>
              <select id="parent-dashboard-learner" value={selected.id} onChange={(event) => setSelectedId(Number(event.target.value))}
                className="mt-2 min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:max-w-sm">
                {learners.map((learner) => <option key={learner.id} value={learner.id}>{learnerName(learner)} (@{learner.username})</option>)}
              </select>
            </div>
          ) : <p className="break-words text-sm font-medium">Learner: {learnerName(selected)}</p>}
          <LearnerDashboard key={selected.id} learner={selected} refreshLearners={refreshLearners} />
        </>
      ) : <p className={panelClass}>No verified learners are linked to your account. Contact your school administrator.</p>}
      <ReportAccess />
    </section>
  );
}

function DashboardLoading({ label }: { label: string }) {
  return <div role="status" aria-live="polite"><span className="sr-only">{label}</span><Skeleton className="h-28 rounded-2xl" /></div>;
}

function DashboardError({ status, retry }: { status: number; retry: () => void }) {
  return <section role="alert" className={panelClass}>
    <h2 className="text-lg font-semibold">Dashboard summary unavailable</h2>
    <p className="mt-2 text-sm text-muted-foreground">{summaryError(status)}</p>
    <Button type="button" variant="outline" className="mt-4 min-h-11" onClick={retry}>{status === 404 ? "Refresh learners" : "Try again"}</Button>
  </section>;
}

function LearnerDashboard({ learner, refreshLearners }: { learner: UserIdentity; refreshLearners: () => void }) {
  const [summary, setSummary] = useState<ParentLearnerDashboard | null>(null);
  const [error, setError] = useState<number | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const [reportsExpanded, setReportsExpanded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void loadParentLearnerDashboard(learner.id, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok && result.data.student_id === learner.id) {
        setSummary(result.data);
      } else {
        setError(result.ok ? 502 : result.status);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError(0);
    });
    return () => controller.abort();
  }, [learner.id, requestVersion]);

  if (error !== null) return <DashboardError status={error} retry={error === 404 ? refreshLearners : () => {
    setError(null);
    setRequestVersion((value) => value + 1);
  }} />;
  if (!summary) return <DashboardLoading label={`Loading dashboard for ${learnerName(learner)}.`} />;
  const latest = summary.results.at(-1);
  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-12">
        <section aria-labelledby="parent-overview-heading" className="min-w-0 lg:col-span-12">
          <h2 id="parent-overview-heading" className="mb-3 text-sm font-semibold tracking-wide text-sky-900 dark:text-sky-200">Report Overview</h2>
          <dl className="grid gap-px overflow-hidden rounded-2xl border border-[#c8d9e8] bg-[#d1deea] shadow-[0_2px_4px_rgba(15,23,42,0.03),0_16px_32px_-24px_rgba(15,23,42,0.2)] sm:grid-cols-2 dark:border-sky-900/60 dark:bg-sky-900/50 dark:shadow-none">
            {[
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
      <div data-parent-main-row className="grid min-w-0 items-start gap-4 lg:col-span-12 lg:grid-cols-12">
      <section aria-labelledby="parent-performance-heading" className={cn(panelClass, "lg:col-span-7")}>
        <h2 id="parent-performance-heading" className="text-xl font-semibold tracking-tight">Performance Trend</h2>
        <p id="parent-performance-description" className="mt-1 text-sm leading-6 text-muted-foreground">Recent approved assessment scores, oldest to newest; not lifetime skill mastery.</p>
        {latest ? <p className="mt-3 break-words text-sm"><strong>Latest result:</strong>{" "}
          <Link className="underline" href={`/workspace/reports/${latest.request_id}`}>{latest.assessment_title}</Link>{" — "}
          {latest.earned_points} / {latest.total_points} points ({latest.percentage}%)
        </p> : null}
        <ParentPerformanceChart learner={learner} results={summary.results} />
      </section>
      <div data-parent-attention-column className="grid min-w-0 gap-4 lg:col-span-5">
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
          <section aria-labelledby="parent-recommendation-heading" className={panelClass}>
            <h2 id="parent-recommendation-heading" className="text-lg font-semibold">Teacher-Approved Recommendation</h2>
            {summary.recommendation ? <>
              <p className="mt-2 break-words text-sm font-medium">{summary.recommendation.assessment_title}</p>
              <p className="mt-2 break-words text-sm leading-6 text-muted-foreground">{summary.recommendation.summary}</p>
              <Link href={`/workspace/reports/${summary.recommendation.request_id}`} className={`${linkClass} mt-3`}>View full report</Link>
            </> : <p className="mt-3 text-sm text-muted-foreground">No Teacher-approved recommendation is available in this learner&apos;s reports.</p>}
          </section>
      </div>
      </div>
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
          <section aria-labelledby="parent-skills-heading" className={cn(panelClass, "lg:col-span-5")}>
            <h2 id="parent-skills-heading" className="text-lg font-semibold">Skill Progress</h2>
            <p className="mt-1 text-sm text-muted-foreground">Based on scored skills in up to six recent approved assessment results.</p>
            {summary.skill_progress.length ? <ul className="mt-3 space-y-3">
              {summary.skill_progress.map((skill) => <li key={skill.skill_id}>
                <div className="flex flex-wrap justify-between gap-x-3 text-sm">
                  <span className="min-w-0 break-words font-medium">{skill.skill_name}</span>
                  <span className="text-muted-foreground">{skill.percentage}% · {skill.level}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-950" aria-hidden="true">
                  <div className="h-full rounded-full bg-sky-700 dark:bg-sky-400" style={{ width: `${skill.percentage}%` }} />
                </div>
              </li>)}
            </ul> : <p className="mt-3 text-sm text-muted-foreground">Not enough scored skill evidence to show progress yet.</p>}
          </section>
        </div>
    </div>
  );
}

export function ParentDashboardSummaryPanel() {
  const { user } = useAuth();
  if (user?.role !== "PARENT") return null;
  return <ParentDashboardData key={user.id} />;
}
