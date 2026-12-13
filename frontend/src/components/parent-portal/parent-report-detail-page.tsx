"use client";

import {
  Award,
  ArrowLeft,
  Download,
  LoaderCircle,
  RotateCw,
} from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";

import { ParentReportStatus } from "@/components/parent-portal/parent-report-status";
import { OperationalPage } from "@/components/workspace/operational-page";
import { ParentReportResults } from "@/components/parent-portal/parent-report-results";
import { Button, buttonVariants } from "@/components/ui/button";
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
  if (status === 403) return "Your account does not have permission to access this report.";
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
  if (status === 403) return "Your account does not have permission to download this report.";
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
    content = <ParentReportStatus kind="error" title="Report request unavailable" message="This report request is unavailable or does not belong to you." marker={{ "data-report-request-unavailable": true }} />;
  } else if (phase.kind === "loading") {
    content = <ParentReportStatus kind="loading" title="Loading report request." message="Retrieving your report request." />;
  } else if (phase.kind === "error") {
    content = <ParentReportStatus kind="error" title="Report request unavailable" message={phase.message} marker={{ "data-report-request-unavailable": true }} action={<Button type="button" variant="outline" onClick={() => setReloadKey((value) => value + 1)}><RotateCw aria-hidden="true" className="size-4" />Try again</Button>} />;
  } else if (phase.detail.status !== "APPROVED" || !phase.detail.report) {
    const isPending = phase.detail.status === "PENDING";
    content = (
      <ParentReportStatus
        kind={isPending ? "pending" : "info"}
        title={isPending ? "Waiting for teacher review" : "Report not available"}
        message={isPending ? "Your teacher has not yet reviewed this request. Check back later." : "This request was not approved. The report is not available."}
        marker={{ "data-report-request-status": phase.detail.status }}
      />
    );
  } else {
    const { report } = phase.detail;
    const validSkillBreakdown = report.skill_breakdown.filter(
      isValidSkillChartEntry,
    );
    content = (
      <article data-parent-approved-report aria-label="Approved learner report">
        <style>{`
          [data-parent-approved-report] [data-parent-print-guide] { display: none; }
          @media print {
            [data-parent-approved-report] [data-parent-print-guide] { display: block; }
            body:has([data-parent-approved-report]) *:not(:has([data-parent-approved-report])):not([data-parent-approved-report]):not([data-parent-approved-report] *) { display: none !important; }
            body:has([data-parent-approved-report]) *:has([data-parent-approved-report]) { display: block !important; padding: 0 !important; margin: 0 !important; width: auto !important; max-width: none !important; min-height: 0 !important; overflow: visible !important; }
            [data-parent-approved-report] { width: 100%; background: white !important; }
            [data-parent-approved-report] * { color: black !important; box-shadow: none !important; }
            [data-parent-approved-report] [data-report-controls] { display: none !important; }
            [data-parent-approved-report] [data-parent-skill-table] { display: table; }
            [data-parent-approved-report] [data-parent-skill-table] thead { display: table-header-group; position: static; width: auto; height: auto; margin: 0; overflow: visible; clip: auto; white-space: normal; }
            [data-parent-approved-report] [data-parent-skill-table] tbody { display: table-row-group; }
            [data-parent-approved-report] [data-parent-skill-table] tr { display: table-row; break-inside: avoid; }
            [data-parent-approved-report] [data-parent-skill-table] :is(th, td) { display: table-cell; padding: 0.25rem; }
          }
        `}</style>
        <div className="op-surface p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                {[report.learner.first_name, report.learner.last_name].filter(Boolean).join(" ") || report.learner.username} · @{report.learner.username}
              </p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]">
                {report.assessment_title}
              </h2>
              <span className="mt-2 inline-flex rounded-control bg-success-surface px-2 py-1 text-xs font-semibold text-success">Report ready</span>
            </div>
            <div data-report-controls className="flex flex-wrap items-center gap-2">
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
          </div>
          <dl className="mt-4 grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Submitted</dt><dd><time dateTime={report.submitted_at}>{formatDate(report.submitted_at)}</time></dd></div>
            <div><dt className="text-muted-foreground">Report approved</dt><dd>{report.approved_at ? <time dateTime={report.approved_at}>{new Date(report.approved_at).toISOString().slice(0, 16).replace("T", " ")} UTC</time> : "Approval date unavailable"}</dd></div>
          </dl>
        </div>

        <ParentReportResults
          earned={report.earned_points}
          total={report.total_points}
          percentage={report.percentage}
          skills={validSkillBreakdown}
          recommendation={report.recommendation ? (
            <section aria-labelledby="recommendation-heading" className="op-surface min-w-0 p-4 sm:p-5 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-center justify-between gap-2">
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
              <div className="mt-3">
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
              </div>
            </section>
          ) : null}
        />
      </article>
    );
  }

  return (
    <OperationalPage
      headingId="parent-report-request-heading"
      title={phase.kind === "loaded" && phase.detail.status === "APPROVED" && phase.detail.report ? "Learner report" : phase.kind === "loaded" ? phase.detail.assessment_title : "Report request"}
      description={phase.kind === "loaded" && phase.detail.status === "APPROVED" && phase.detail.report ? "Review the teacher-approved assessment report." : "Review your report request."}
      actions={<Link href="/workspace/reports" className={cn(buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" }))}><ArrowLeft aria-hidden="true" className="size-4" />Back to reports</Link>}
    >
      {content}
    </OperationalPage>
  );
}
