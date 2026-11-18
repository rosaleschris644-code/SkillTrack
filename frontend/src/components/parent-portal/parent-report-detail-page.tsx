"use client";

import {
  Award,
  CircleAlert,
  Download,
  LoaderCircle,
  RotateCw,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { SkillLevelGuide } from "@/components/assessments/skill-level-guide";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { SkillBreakdownEntry } from "@/lib/assessments/types";
import {
  downloadParentReportPdf,
  loadParentReportRequestDetail,
} from "@/lib/parent-portal/client";
import { parsePositiveResourceId } from "@/lib/resource-id";
import type { ParentReportRequestDetail } from "@/lib/parent-portal/types";

function isValidSkillChartEntry(entry: unknown): entry is SkillBreakdownEntry {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
    return false;
  }
  const candidate = entry as Partial<SkillBreakdownEntry>;
  if (
    !Number.isSafeInteger(candidate.skill_id) ||
    (candidate.skill_id as number) <= 0 ||
    typeof candidate.skill_name !== "string" ||
    !candidate.skill_name.trim() ||
    !Number.isSafeInteger(candidate.earned) ||
    !Number.isSafeInteger(candidate.possible) ||
    (candidate.earned as number) < 0 ||
    (candidate.possible as number) < 0 ||
    (candidate.earned as number) > (candidate.possible as number) ||
    !Number.isSafeInteger(candidate.percentage) ||
    (candidate.percentage as number) < 0 ||
    (candidate.percentage as number) > 100 ||
    !["Proficient", "Developing", "Needs Improvement"].includes(
      candidate.level as string,
    )
  ) {
    return false;
  }

  const earned = candidate.earned as number;
  const possible = candidate.possible as number;
  const percentage = candidate.percentage as number;
  if (possible === 0) return earned === 0 && percentage === 0;

  // Match the backend's round-to-even percentage calculation.
  const rawPercentage = (earned / possible) * 100;
  const lower = Math.floor(rawPercentage);
  const fraction = rawPercentage - lower;
  const rounded =
    fraction < 0.5
      ? lower
      : fraction > 0.5
        ? lower + 1
        : lower % 2 === 0
          ? lower
          : lower + 1;
  return rounded === percentage;
}

function describeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Reports are available only to parents.";
  if (status === 404) {
    return "This report request is unavailable or does not belong to you.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this report request. Please try again.";
}

function describeDownloadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Reports are available only to parents.";
  if (status === 404) {
    return "This report is unavailable or your access has changed.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not download this report. Please try again.";
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; detail: ParentReportRequestDetail };

type DownloadState =
  | { requestId: number | null; kind: "idle" }
  | { requestId: number; kind: "pending" }
  | { requestId: number; kind: "error"; message: string };

interface ParentReportDetailPageProps {
  requestId: string;
}

export function ParentReportDetailPage({
  requestId: rawRequestId,
}: ParentReportDetailPageProps) {
  const requestId = parsePositiveResourceId(rawRequestId);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [downloadState, setDownloadState] = useState<DownloadState>({
    requestId: null,
    kind: "idle",
  });
  const downloadControllerRef = useRef<AbortController | null>(null);
  const effectiveKey = `${requestId}::${reloadKey}`;

  // Render-time reset (React's documented pattern for adjusting state from a
  // changed prop/key) rather than an unconditional setState in the effect
  // body, which would trigger a cascading render on every key change.
  const [committedKey, setCommittedKey] = useState(effectiveKey);
  if (committedKey !== effectiveKey) {
    setCommittedKey(effectiveKey);
    setPhase({ kind: "loading" });
  }

  useEffect(() => {
    if (!requestId) {
      return;
    }
    const controller = new AbortController();

    void loadParentReportRequestDetail(requestId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setPhase(
          result.ok
            ? { kind: "loaded", detail: result.data }
            : { kind: "error", message: describeError(result.status) },
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPhase({ kind: "error", message: describeError(0) });
      });

    return () => controller.abort();
  }, [requestId, reloadKey]);

  useEffect(() => {
    return () => {
      downloadControllerRef.current?.abort();
      downloadControllerRef.current = null;
    };
  }, [requestId]);

  const currentDownloadState =
    downloadState.requestId === requestId
      ? downloadState
      : ({ requestId: null, kind: "idle" } as const);

  async function handleDownloadPdf() {
    if (!requestId || downloadControllerRef.current) return;

    const controller = new AbortController();
    downloadControllerRef.current = controller;
    setDownloadState({ requestId, kind: "pending" });

    try {
      const result = await downloadParentReportPdf(requestId, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.ok) {
        setDownloadState({
          requestId,
          kind: "error",
          message: describeDownloadError(result.status),
        });
        return;
      }

      const objectUrl = URL.createObjectURL(result.data);
      const downloadLink = document.createElement("a");
      try {
        downloadLink.href = objectUrl;
        downloadLink.download = "skilltrack-report.pdf";
        downloadLink.hidden = true;
        document.body.appendChild(downloadLink);
        downloadLink.click();
      } finally {
        downloadLink.remove();
        URL.revokeObjectURL(objectUrl);
      }
    } catch {
      if (!controller.signal.aborted) {
        setDownloadState({
          requestId,
          kind: "error",
          message: describeDownloadError(0),
        });
      }
    } finally {
      if (downloadControllerRef.current === controller) {
        downloadControllerRef.current = null;
        if (!controller.signal.aborted) {
          setDownloadState((current) =>
            current.requestId === requestId && current.kind === "pending"
              ? { requestId, kind: "idle" }
              : current,
          );
        }
      }
    }
  }

  let content: React.ReactNode;
  if (!requestId) {
    content = (
      <section
        data-report-request-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Report request unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This report request is unavailable or does not belong to you.
            </p>
          </div>
        </div>
      </section>
    );
  } else if (phase.kind === "loading") {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-48 items-center justify-center rounded-2xl border border-sky-100 bg-card text-sm text-muted-foreground dark:border-sky-900/40"
      >
        <LoaderCircle
          aria-hidden="true"
          className="mr-2 size-5 animate-spin text-sky-700 dark:text-sky-300"
        />
        Loading report request.
      </div>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-report-request-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Report request unavailable</h2>
            <p className="mt-1 text-sm leading-6">{phase.message}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => setReloadKey((value) => value + 1)}
          className="mt-5 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  } else if (phase.detail.status !== "APPROVED" || !phase.detail.report) {
    const isPending = phase.detail.status === "PENDING";
    content = (
      <div
        data-report-request-status={phase.detail.status}
        className="rounded-2xl border border-sky-100 bg-card p-8 text-center dark:border-sky-900/40"
      >
        <span
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
            isPending
              ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
              : "border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          {isPending ? "Waiting for teacher review" : "Report not available"}
        </span>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          {isPending
            ? "Your teacher has not yet reviewed this request. Check back later."
            : "This request was not approved. The report is not available."}
        </p>
      </div>
    );
  } else {
    const { report } = phase.detail;
    const validSkillBreakdown = report.skill_breakdown.filter(
      isValidSkillChartEntry,
    );
    content = (
      <article data-parent-approved-report aria-label="Approved learner report">
        <style>{`
          @media print {
            body:has([data-parent-approved-report]) *:not(:has([data-parent-approved-report])):not([data-parent-approved-report]):not([data-parent-approved-report] *) { display: none !important; }
            body:has([data-parent-approved-report]) *:has([data-parent-approved-report]) { display: block !important; padding: 0 !important; margin: 0 !important; width: auto !important; max-width: none !important; min-height: 0 !important; overflow: visible !important; }
            [data-parent-approved-report] { width: 100%; background: white !important; }
            [data-parent-approved-report] * { color: black !important; box-shadow: none !important; }
            [data-parent-approved-report] [data-report-controls] { display: none !important; }
          }
        `}</style>
        <div className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none">
          <p className="text-sm text-muted-foreground">
            {report.learner.first_name} {report.learner.last_name}
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            {report.assessment_title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Submitted {formatDate(report.submitted_at)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">Report approved: {report.approved_at
            ? <time dateTime={report.approved_at}>{new Date(report.approved_at).toISOString().slice(0, 16).replace("T", " ")} UTC</time>
            : "Approval date unavailable"}</p>

          <div data-report-controls className="mt-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <Button type="button" size="lg" variant="outline" onClick={() => window.print()}>Print</Button>
            <Button
              type="button"
              size="lg"
              disabled={currentDownloadState.kind === "pending"}
              aria-busy={currentDownloadState.kind === "pending"}
              aria-describedby={
                currentDownloadState.kind === "error"
                  ? "report-pdf-download-error"
                  : undefined
              }
              onClick={() => void handleDownloadPdf()}
              className="h-11 w-full rounded-xl bg-sky-800 px-4 text-white hover:bg-sky-900 focus-visible:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto dark:bg-sky-700 dark:hover:bg-sky-600"
            >
              {currentDownloadState.kind === "pending" ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Download aria-hidden="true" className="size-4" />
              )}
              {currentDownloadState.kind === "pending"
                ? "Preparing PDF..."
                : "Download PDF"}
            </Button>
            {currentDownloadState.kind === "pending" ? (
              <span role="status" aria-live="polite" className="sr-only">
                Preparing PDF...
              </span>
            ) : null}
            {currentDownloadState.kind === "error" ? (
              <p
                id="report-pdf-download-error"
                role="alert"
                className="text-sm leading-6 text-red-700 dark:text-red-300"
              >
                {currentDownloadState.message}
              </p>
            ) : null}
          </div>

          <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-border pt-6">
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Earned
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-foreground">
                {report.earned_points}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Possible
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-foreground">
                {report.total_points}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Percentage
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-foreground">
                {report.percentage}%
              </dd>
            </div>
          </dl>
        </div>

        {validSkillBreakdown.length > 0 ? (
          <section aria-labelledby="skill-breakdown-heading" className="mt-6">
            <h2
              id="skill-breakdown-heading"
              className="flex items-center gap-2 text-lg font-semibold text-foreground"
            >
              <Award aria-hidden="true" className="size-5 text-sky-800 dark:text-sky-300" />
              Skill breakdown
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Performance in this assessment only; this does not represent lifetime mastery or progress over time.
            </p>
            <ul aria-label="Skill performance in this assessment" className="mt-4 space-y-3">
              {validSkillBreakdown.map((entry) => (
                <li
                  key={entry.skill_id}
                  className="rounded-2xl border border-sky-100 bg-card p-4 dark:border-sky-900/40 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <h3 className="min-w-0 break-words font-semibold text-foreground [overflow-wrap:anywhere]">
                      {entry.skill_name}
                    </h3>
                    <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200">
                      {entry.level}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div
                      role="progressbar"
                      aria-label={`Performance for ${entry.skill_name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={entry.percentage}
                      aria-valuetext={`${entry.earned} of ${entry.possible} points, ${entry.percentage}%`}
                      className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-950/70"
                    >
                      <div
                        aria-hidden="true"
                        className="h-full rounded-full bg-sky-700 transition-[width] dark:bg-sky-400"
                        style={{ width: `${entry.percentage}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                      {entry.percentage}%
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {entry.earned} of {entry.possible} points
                  </p>
                </li>
              ))}
            </ul>
            <SkillLevelGuide />
          </section>
        ) : null}

        {report.recommendation ? (
          <section aria-labelledby="recommendation-heading" className="mt-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="recommendation-heading"
                className="flex items-center gap-2 text-lg font-semibold text-foreground"
              >
                <Award aria-hidden="true" className="size-5 text-sky-800 dark:text-sky-300" />
                Teacher recommendation
              </h2>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
                {report.recommendation.is_teacher_revised
                  ? "Teacher revised"
                  : "Teacher reviewed"}
              </span>
            </div>
            <Card className="mt-4 gap-0 rounded-2xl border border-sky-100 bg-card py-0 dark:border-sky-900/40">
              <CardContent className="p-5 sm:p-6">
                <p className="text-sm leading-6 text-foreground">
                  {report.recommendation.content.summary}
                </p>

                {report.recommendation.content.strengths.length > 0 ? (
                  <div className="mt-4">
                    <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Strengths
                    </h3>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
                      {report.recommendation.content.strengths.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {report.recommendation.content.focus_areas.length > 0 ? (
                  <div className="mt-4">
                    <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Focus areas
                    </h3>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
                      {report.recommendation.content.focus_areas.map(
                        (item) => (
                          <li key={item}>{item}</li>
                        ),
                      )}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-4">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Recommended actions
                  </h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
                    {report.recommendation.content.recommended_actions.map(
                      (item) => (
                        <li key={item}>{item}</li>
                      ),
                    )}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </section>
        ) : null}
      </article>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Report request"
      title={
        phase.kind === "loaded"
          ? phase.detail.assessment_title
          : "Report request"
      }
      description="Review your report request and, once approved, the learner's teacher-reviewed result."
      backHref="/workspace/reports"
      backLabel="Back to reports"
    >
      {content}
      <Link
        href="/workspace/reports"
        className="mt-8 inline-flex min-h-11 items-center justify-center rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
      >
        Back to reports
      </Link>
    </AssessmentPageShell>
  );
}
