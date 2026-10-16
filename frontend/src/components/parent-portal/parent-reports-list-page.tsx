"use client";

import { CircleAlert, FileText, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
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
  if (status === 403) return "Reports are available only to parents.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your reports. Please try again.";
}

const STATUS_LABEL: Record<ParentReportRequestStatus, string> = {
  PENDING: "Waiting for Teacher review",
  APPROVED: "Report ready",
  REJECTED: "Report not approved",
};

const STATUS_ACTION: Record<ParentReportRequestStatus, string> = {
  PENDING: "View request",
  APPROVED: "View report",
  REJECTED: "View request",
};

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

  let content: React.ReactNode;
  if (phase.kind === "loading") {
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
        {isReconciling ? "Checking report request status." : "Loading your reports."}
      </div>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-parent-reports-error
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Reports unavailable</h2>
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
          {isReconciling ? "Refresh status" : "Try again"}
        </Button>
      </section>
    );
  } else if (phase.students.length === 0) {
    content = (
      <div
        data-no-linked-children
        className="rounded-2xl border border-sky-100 bg-card p-8 text-center text-sm text-muted-foreground dark:border-sky-900/40"
      >
        No verified linked learner is connected to your account yet. Contact
        your school administrator to set up a verified link.
      </div>
    );
  } else if (phase.results.length === 0) {
    content = (
      <div
        data-no-reportable-results
        className="rounded-2xl border border-sky-100 bg-card p-8 text-center text-sm text-muted-foreground dark:border-sky-900/40"
      >
        No submitted results are available to request yet.
      </div>
    );
  } else {
    content = (
      <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
        {phase.results.map((result) => (
          <li key={result.id}>
            <article className="flex min-w-0 flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:py-5">
                <div className="min-w-0">
                  <p className="break-words font-semibold text-foreground">
                    {result.assessment_title}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {result.student.first_name} {result.student.last_name}
                  </p>
                </div>
                <div
                  role="group"
                  aria-label={`Actions for ${result.assessment_title}`}
                  className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end"
                >
                  {result.request_status === null ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={pendingSubmissionId !== null || isReconciling}
                    onClick={() => void handleRequest(result.id)}
                    aria-label={`Request report for ${result.assessment_title}`}
                    className="min-h-10 rounded-xl bg-sky-900 px-4 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
                  >
                    <FileText aria-hidden="true" className="size-3.5" />
                    {pendingSubmissionId === result.id
                      ? "Requesting…"
                      : "Request report"}
                  </Button>
                ) : (
                  <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
                    <p className="text-sm text-muted-foreground">
                      {STATUS_LABEL[result.request_status]}
                    </p>
                    <Link
                      href={`/workspace/reports/${result.request_id}`}
                      aria-label={`${STATUS_ACTION[result.request_status]} for ${result.assessment_title} (${[result.student.first_name, result.student.last_name].filter(Boolean).join(" ") || result.student.username})`}
                      className="inline-flex min-h-10 items-center justify-center rounded-xl border border-sky-200 bg-card px-3 py-2 text-sm font-semibold text-sky-900 outline-none transition-colors hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/40"
                    >
                      {STATUS_ACTION[result.request_status]}
                    </Link>
                  </div>
                  )}
                </div>
            </article>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Reports"
      title="Learner reports"
      description="Request teacher-approved reports for submitted learner results and track each request."
      backHref="/workspace"
      backLabel="Back to dashboard"
      compactHeader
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
      {content}
    </AssessmentPageShell>
  );
}
