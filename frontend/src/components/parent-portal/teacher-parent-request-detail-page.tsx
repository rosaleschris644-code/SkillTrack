"use client";

import { Check, CircleAlert, LoaderCircle, RotateCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import {
  approveParentReportRequest,
  loadTeacherParentReportRequestDetail,
  rejectParentReportRequest,
} from "@/lib/parent-portal/client";
import { parsePositiveResourceId } from "@/lib/resource-id";
import type {
  ParentReportRequestStatus,
  TeacherParentReportRequest,
} from "@/lib/parent-portal/types";

function describeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Parent requests are available only to teachers and administrators.";
  }
  if (status === 404) {
    return "This request is unavailable or does not belong to one of your assessments.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this request. Please try again.";
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

const STATUS_LABEL: Record<ParentReportRequestStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

const STATUS_STYLES: Record<ParentReportRequestStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200",
  REJECTED: "border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
};

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; request: TeacherParentReportRequest };

interface TeacherParentRequestDetailPageProps {
  requestId: string;
}

export function TeacherParentRequestDetailPage({
  requestId,
}: TeacherParentRequestDetailPageProps) {
  const { user } = useAuth();
  return <TeacherParentRequestContent key={`${user?.id}:${user?.role}:${requestId}`} requestId={requestId} />;
}

function TeacherParentRequestContent({
  requestId: rawRequestId,
}: TeacherParentRequestDetailPageProps) {
  const requestId = parsePositiveResourceId(rawRequestId);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isReconciling, setIsReconciling] = useState(false);
  const uncertainRef = useRef(false);
  const mutationRef = useRef<AbortController | null>(null);
  const effectiveKey = `${requestId}::${reloadKey}`;

  useEffect(() => () => mutationRef.current?.abort(), []);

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

    void loadTeacherParentReportRequestDetail(requestId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setPhase(
          result.ok
            ? { kind: "loaded", request: result.data }
            : { kind: "error", message: describeError(result.status) },
        );
        if (result.ok && uncertainRef.current) {
          uncertainRef.current = false;
          setIsReconciling(false);
          setReviewError("The request status has been refreshed.");
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPhase({ kind: "error", message: describeError(0) });
      });

    return () => controller.abort();
  }, [requestId, reloadKey]);

  async function handleReview(action: "approve" | "reject") {
    if (!requestId || mutationRef.current || uncertainRef.current) return;
    const controller = new AbortController();
    mutationRef.current = controller;
    setIsReviewing(true);
    setReviewError(null);
    try {
      const result = await (action === "approve"
        ? approveParentReportRequest(requestId, controller.signal)
        : rejectParentReportRequest(requestId, controller.signal));
      if (controller.signal.aborted) return;
      if (!result.ok) {
        setReviewError(
          result.error?.detail ??
            "We could not update this request. Please try again.",
        );
        return;
      }
      setPhase({ kind: "loaded", request: result.data });
    } catch {
      if (controller.signal.aborted) return;
      uncertainRef.current = true;
      setIsReconciling(true);
      setReviewError(
        "We could not confirm whether your decision was processed. Refresh status before trying again.",
      );
      setReloadKey((value) => value + 1);
    } finally {
      if (mutationRef.current === controller) mutationRef.current = null;
      if (!controller.signal.aborted) setIsReviewing(false);
    }
  }

  let content: React.ReactNode;
  if (!requestId) {
    content = (
      <section
        data-parent-request-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Request unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This request is unavailable or does not belong to one of your
              assessments.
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
        {isReconciling ? "Checking request status." : "Loading request."}
      </div>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-parent-request-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Request unavailable</h2>
            <p className="mt-1 text-sm leading-6">{phase.message}</p>
            {isReconciling ? <p className="mt-2 text-sm leading-6">{reviewError}</p> : null}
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
  } else {
    const { request } = phase;
    const isPending = request.status === "PENDING";
    content = (
      <div className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[request.status]}`}
          >
            {STATUS_LABEL[request.status]}
          </span>
        </div>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-foreground">
          {request.assessment_title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Submitted {formatDate(request.submitted_at)}
        </p>

        <dl className="mt-6 grid gap-4 border-t border-border pt-6 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Parent
            </dt>
            <dd className="mt-1 text-sm font-medium text-foreground">
              {request.parent.first_name} {request.parent.last_name} (@
              {request.parent.username})
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Learner
            </dt>
            <dd className="mt-1 text-sm font-medium text-foreground">
              {request.student.first_name} {request.student.last_name} (@
              {request.student.username})
            </dd>
          </div>
        </dl>

        {reviewError ? (
          <p
            role="alert"
            aria-live="assertive"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
          >
            {reviewError}
          </p>
        ) : null}

        {isPending ? (
          <div className="mt-6 flex flex-wrap gap-3 border-t border-border pt-6">
            <Button
              type="button"
              disabled={isReviewing || isReconciling}
              onClick={() => void handleReview("approve")}
              className="h-11 rounded-xl bg-emerald-700 px-5 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Check aria-hidden="true" className="size-4" />
              Approve
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isReviewing || isReconciling}
              onClick={() => void handleReview("reject")}
              className="h-11 rounded-xl border-red-300 bg-white px-5 text-red-900 hover:bg-red-50 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
            >
              <X aria-hidden="true" className="size-4" />
              Reject
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Parent request"
      title="Parent report request"
      description="Review the requesting parent and learner before approving or rejecting access to this result."
      backHref="/workspace/parent-requests"
      backLabel="Back to parent requests"
    >
      {content}
    </AssessmentPageShell>
  );
}
