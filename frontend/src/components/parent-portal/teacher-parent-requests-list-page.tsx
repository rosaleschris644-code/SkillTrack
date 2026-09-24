"use client";

import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { Button } from "@/components/ui/button";
import { loadTeacherParentReportRequests } from "@/lib/parent-portal/client";
import type {
  ParentReportRequestStatus,
  TeacherParentReportRequest,
  UserIdentity,
} from "@/lib/parent-portal/types";

function identityDisplayName(identity: UserIdentity): string {
  const fullName = [identity.first_name.trim(), identity.last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName || `@${identity.username}`;
}

function describeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Parent requests are available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load parent requests. Please try again.";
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
  | { kind: "loaded"; requests: TeacherParentReportRequest[] };

export function TeacherParentRequestsListPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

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

    void loadTeacherParentReportRequests(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setPhase(
          result.ok
            ? { kind: "loaded", requests: result.data }
            : { kind: "error", message: describeError(result.status) },
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPhase({ kind: "error", message: describeError(0) });
      });

    return () => controller.abort();
  }, [reloadKey]);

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
        Loading parent requests.
      </div>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-parent-requests-error
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Parent requests unavailable</h2>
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
  } else if (phase.requests.length === 0) {
    content = (
      <div
        data-no-parent-requests
        className="rounded-2xl border border-sky-100 bg-card p-8 text-center text-sm text-muted-foreground dark:border-sky-900/40"
      >
        No parents have requested a report for your assessments yet.
      </div>
    );
  } else {
    content = (
      <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
        {phase.requests.map((item) => (
          <li key={item.id}>
            <Link
              href={`/workspace/parent-requests/${item.id}`}
              aria-label={`Review ${item.assessment_title} parent request from ${identityDisplayName(item.parent)} for ${identityDisplayName(item.student)}`}
              className="block rounded-xl outline-none transition hover:bg-sky-50/70 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:hover:bg-sky-950/20"
            >
              <article className="flex min-w-0 flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:py-5">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-foreground">
                      {item.assessment_title}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Parent: {identityDisplayName(item.parent)} · Learner:{" "}
                      {identityDisplayName(item.student)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 self-start rounded-full border px-2.5 py-1 text-xs font-semibold sm:self-auto ${STATUS_STYLES[item.status]}`}
                  >
                    {STATUS_LABEL[item.status]}
                  </span>
              </article>
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Parent requests"
      title="Parent report requests"
      description="Review and approve or reject parent requests for read-only access to a learner's submitted result."
      backHref="/workspace"
      backLabel="Back to workspace"
    >
      {content}
    </AssessmentPageShell>
  );
}
