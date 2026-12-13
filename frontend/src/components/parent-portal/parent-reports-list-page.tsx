"use client";

import { ArrowLeft, FileText, RotateCw } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";

import { ParentReportStatus } from "@/components/parent-portal/parent-report-status";
import { OperationalPage } from "@/components/workspace/operational-page";
import { useAuth } from "@/components/auth/use-auth";
import { Badge } from "@/components/ui/badge";
import { AdaptiveRecords, RecordField } from "@/components/ui/adaptive-records";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  createParentReportRequest,
  loadLinkedStudents,
  loadReportableResults,
} from "@/lib/parent-portal/client";
import type {
  ParentReportRequestStatus,
  ReportableSubmission,
  UserIdentity,
} from "@/lib/parent-portal/types";

function describeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Your account does not have permission to access these reports.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your reports. Please try again.";
}

const STATUS_LABEL: Record<ParentReportRequestStatus, string> = {
  PENDING: "Waiting for Teacher review",
  APPROVED: "Report ready",
  REJECTED: "Report not available",
};

const STATUS_ACTION: Record<ParentReportRequestStatus, string> = {
  PENDING: "View request",
  APPROVED: "View report",
  REJECTED: "View request",
};

const PAGE_SIZE = 10;
const STATUS_COLORS: Record<ParentReportRequestStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200",
  REJECTED: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-200",
};
const DATE_FORMATTER = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function formatSubmitted(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : DATE_FORMATTER.format(date);
}

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | {
      kind: "loaded";
      students: UserIdentity[];
      results: ReportableSubmission[];
    };

export function ParentReportsListPage() {
  const { user } = useAuth();
  return <ParentReportsListContent key={`${user?.id}:${user?.role}`} />;
}

function ParentReportsListContent() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState(1);
  const [pendingSubmissionId, setPendingSubmissionId] = useState<
    number | null
  >(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [isReconciling, setIsReconciling] = useState(false);
  const uncertainRef = useRef(false);
  const mutationRef = useRef<AbortController | null>(null);

  useEffect(() => () => mutationRef.current?.abort(), []);

  // Render-time reset (React's documented pattern for adjusting state from a
  // changed prop/key) rather than an unconditional setState in the effect
  // body, which would trigger a cascading render on every reloadKey change.
  const [committedReloadKey, setCommittedReloadKey] = useState(reloadKey);
  if (committedReloadKey !== reloadKey) {
    setCommittedReloadKey(reloadKey);
    setPhase({ kind: "loading" });
  }

  useEffect(() => {
    const controller = new AbortController();

    void Promise.all([
      loadLinkedStudents(controller.signal),
      loadReportableResults(controller.signal),
    ])
      .then(([studentsOutcome, resultsOutcome]) => {
        if (controller.signal.aborted) return;
        if (!studentsOutcome.ok) {
          setPhase({
            kind: "error",
            message: describeError(studentsOutcome.status),
          });
          return;
        }
        if (!resultsOutcome.ok) {
          setPhase({
            kind: "error",
            message: describeError(resultsOutcome.status),
          });
          return;
        }
        setPhase({
          kind: "loaded",
          students: studentsOutcome.data,
          results: resultsOutcome.data,
        });
        if (uncertainRef.current) {
          uncertainRef.current = false;
          setIsReconciling(false);
          setRequestError("The list has been refreshed. Check the current request status below.");
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPhase({ kind: "error", message: describeError(0) });
      });

    return () => controller.abort();
  }, [reloadKey]);

  async function handleRequest(submissionId: number) {
    if (mutationRef.current || uncertainRef.current) return;
    const controller = new AbortController();
    mutationRef.current = controller;
    setPendingSubmissionId(submissionId);
    setRequestError(null);
    try {
      const result = await createParentReportRequest(submissionId, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.ok) {
        setRequestError(
          result.error?.detail ??
            "We could not submit this request. Please try again.",
        );
        return;
      }
      setReloadKey((value) => value + 1);
    } catch {
      if (controller.signal.aborted) return;
      // A lost response is not proof the POST failed. Permit only a GET until
      // a fresh authorized list confirms which actions are still available.
      uncertainRef.current = true;
      setIsReconciling(true);
      setRequestError(
        "We could not confirm whether your request was processed. Refresh status before trying again.",
      );
      setReloadKey((value) => value + 1);
    } finally {
      if (mutationRef.current === controller) mutationRef.current = null;
      if (!controller.signal.aborted) setPendingSubmissionId(null);
    }
  }

  const total = phase.kind === "loaded" ? phase.results.length : 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  // Keep page position while checking status; clamp only against fresh results.
  if (phase.kind === "loaded" && page !== currentPage) setPage(currentPage);
  const pageResults = phase.kind === "loaded"
    ? phase.results.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : [];

  let content: React.ReactNode;
  if (phase.kind === "loading") {
    content = <ParentReportStatus kind="loading" title={isReconciling ? "Checking report request status." : "Loading your reports."} />;
  } else if (phase.kind === "error") {
    content = <ParentReportStatus kind="error" title="Reports unavailable" message={phase.message} marker={{ "data-parent-reports-error": true }} action={<Button type="button" variant="outline" onClick={() => setReloadKey((value) => value + 1)}><RotateCw aria-hidden="true" className="size-4" />{isReconciling ? "Refresh status" : "Try again"}</Button>} />;
  } else if (phase.students.length === 0) {
    content = <ParentReportStatus title="No verified linked learner" message="No verified linked learner is connected to your account yet. Contact your school administrator to set up a verified link." marker={{ "data-no-linked-children": true }} />;
  } else if (phase.results.length === 0) {
    content = <ParentReportStatus title="No reportable results" message="No submitted results are available to request yet." marker={{ "data-no-reportable-results": true }} />;
  } else {
    content = (
      <section className="op-surface min-w-0 max-w-full" aria-labelledby="parent-report-records">
        <div className="border-b border-border px-3 py-3 sm:px-4">
          <h2 id="parent-report-records" className="text-base font-semibold text-foreground">Submitted learner results</h2>
          <p className="mt-1 text-sm text-muted-foreground">Reports require Teacher approval.</p>
        </div>
        <AdaptiveRecords embedded label="Learner reports table">
            <caption className="sr-only">Learner reports in the provided order. Ten records per page. Reports require Teacher approval.</caption>
            <thead role="rowgroup" className="op-table-head border-b border-border">
              <tr role="row">
                <th scope="col" role="columnheader" className="w-[28%] px-3 py-3">Assessment</th>
                <th scope="col" role="columnheader" className="w-[22%] px-3 py-3">Learner</th>
                <th scope="col" role="columnheader" className="w-[18%] px-3 py-3">Submitted</th>
                <th scope="col" role="columnheader" className="w-[18%] px-3 py-3">Status</th>
                <th scope="col" role="columnheader" className="w-[12.5rem] px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-border">
              {pageResults.map((result) => (
                <tr role="row" key={result.id} className="align-top">
                  <th scope="row" role="rowheader" className="px-3 py-3 text-left font-normal [overflow-wrap:anywhere]">
                    <p className="break-words font-semibold text-foreground [overflow-wrap:anywhere]">{result.assessment_title}</p>
                  </th>
                  <RecordField label="Learner">
                    <div id={`parent-report-learner-${result.id}`}>
                      <p>{[result.student.first_name, result.student.last_name].filter(Boolean).join(" ") || result.student.username}</p>
                      <p className="mt-1 text-xs text-muted-foreground">@{result.student.username}</p>
                    </div>
                  </RecordField>
                  <RecordField label="Submitted" className="text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                    <time dateTime={result.submitted_at}>{formatSubmitted(result.submitted_at)}</time>
                  </RecordField>
                  <RecordField label="Status">
                    <Badge variant="outline" className={`h-auto min-h-5 max-w-full whitespace-normal leading-5 ${result.request_status === null ? "border-border bg-muted text-muted-foreground" : STATUS_COLORS[result.request_status]}`}>
                      {result.request_status === null ? "Not requested" : STATUS_LABEL[result.request_status]}
                    </Badge>
                  </RecordField>
                  <RecordField span="full">
                    <div
                      role="group"
                      aria-label={`Actions for ${result.assessment_title}`}
                      aria-describedby={`parent-report-learner-${result.id}`}
                      className="op-actions @min-[47rem]/records:justify-end"
                    >
                      {result.request_status === null ? (
                        <Button
                          type="button"
                          size="lg"
                          className="w-full @min-[47rem]/records:w-auto"
                          disabled={pendingSubmissionId !== null || isReconciling}
                          onClick={() => void handleRequest(result.id)}
                          aria-label={`Request report for ${result.assessment_title}`}
                          aria-describedby={`parent-report-learner-${result.id}`}
                        >
                          <FileText aria-hidden="true" className="size-3.5" />
                          {pendingSubmissionId === result.id ? "Requesting…" : "Request report"}
                        </Button>
                      ) : (
                        <Link
                          href={`/workspace/reports/${result.request_id}`}
                          aria-label={`${STATUS_ACTION[result.request_status]} for ${result.assessment_title} (${[result.student.first_name, result.student.last_name].filter(Boolean).join(" ") || result.student.username})`}
                          aria-describedby={`parent-report-learner-${result.id}`}
                          className={cn(buttonVariants({ variant: "outline", size: "lg", className: "w-full @min-[47rem]/records:w-auto" }))}
                        >
                          {STATUS_ACTION[result.request_status]}
                        </Link>
                      )}
                    </div>
                  </RecordField>
                </tr>
              ))}
            </tbody>
          </AdaptiveRecords>
        <nav aria-label="Learner report pages" className="op-pager">
          <p role="status" aria-live="polite" aria-atomic="true" className="text-sm text-muted-foreground">
            Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, total)} of {total} {total === 1 ? "record" : "records"} · Page {currentPage} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </nav>
      </section>
    );
  }

  return (
    <OperationalPage
      headingId="parent-reports-heading"
      title="Learner reports"
      description="Request teacher-approved reports for submitted learner results and track each request."
      actions={<Link href="/workspace" className={cn(buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" }))}><ArrowLeft aria-hidden="true" className="size-4" />Back to dashboard</Link>}
    >
      {requestError ? (
        <p
          role="alert"
          aria-live="assertive"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          {requestError}
        </p>
      ) : null}
      {pendingSubmissionId !== null ? (
        <p role="status" aria-live="polite" className="mb-3 text-sm text-muted-foreground">
          Requesting report. Other report requests are temporarily unavailable.
        </p>
      ) : null}
      {content}
    </OperationalPage>
  );
}
