"use client";

import { ArrowLeft, ChevronDown, CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useContext, useEffect, useRef, useState } from "react";

import { TeacherResultList } from "@/components/assessments/teacher-result-list";
import { TeacherReviewQueue } from "@/components/assessments/teacher-review-queue";
import { eligibleOfficialResults, TeacherScoreDistribution } from "@/components/assessments/teacher-score-distribution";
import { AuthContext } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import {
  loadManagedAssessments,
  loadTeacherAssignments,
  loadTeacherResults,
  parseAssessmentRouteId,
} from "@/lib/assessments/client";
import type {
  ManagedAssessmentListItem,
  TeacherAssignmentListItem,
  TeacherResultListItem,
} from "@/lib/assessments/types";

const LIFECYCLE_LABELS = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
  CLOSED: "Closed",
  ARCHIVED: "Archived",
} as const;

type Read<T> =
  | { kind: "loading" }
  | { kind: "unavailable"; status: number }
  | { kind: "ready"; data: T };

const LOADING = { kind: "loading" } as const;
const UNAVAILABLE = { kind: "unavailable", status: 0 } as const;
type ParticipationStatus = "compatible" | "conflict" | "loading" | "unavailable";

function resultsLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Reviewing results is available only to teachers and administrators.";
  if (status === 502) return "The results response could not be verified. Please try again.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load this assessment's results. Please try again.";
}

function assignmentsAreConsistent(rows: TeacherAssignmentListItem[]): boolean {
  return new Set(rows.map((row) => row.id)).size === rows.length
    && new Set(rows.map((row) => row.student_id)).size === rows.length
    && rows.every((row) => Number.isSafeInteger(row.id) && Number.isSafeInteger(row.student_id));
}

function resultsMatchAssessment(assessmentId: number, rows: TeacherResultListItem[]): boolean {
  const submissions = new Set<number>();
  const studentsByAssignment = new Map<number, number>();
  const assignmentsByStudent = new Map<number, number>();
  return rows.every(({ assessment_id, submission_id, assignment_id, student_id }) => {
    if (assessment_id !== assessmentId || submissions.has(submission_id)
      || ![submission_id, assignment_id, student_id].every(Number.isSafeInteger)
      || (studentsByAssignment.get(assignment_id) ?? student_id) !== student_id
      || (assignmentsByStudent.get(student_id) ?? assignment_id) !== assignment_id) return false;
    submissions.add(submission_id);
    studentsByAssignment.set(assignment_id, student_id);
    assignmentsByStudent.set(student_id, assignment_id);
    return true;
  });
}

function releasePolicy(metadata: ManagedAssessmentListItem) {
  if (metadata.result_release_mode === "IMMEDIATE") return "Immediate release";
  return metadata.results_released_at === null ? "Manual release · Awaiting release" : "Manual release · Released";
}

function ResultsNotice({ title, message, onRetry }: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <section data-results-unavailable role="alert" className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
          {onRetry && <Button type="button" onClick={onRetry} className="mt-3 min-h-10">
            <RotateCw aria-hidden="true" className="size-4" />
            Try again
          </Button>}
        </div>
      </div>
    </section>
  );
}

function participationStatus(assignments: Read<TeacherAssignmentListItem[]>, submitted: Map<number, number>): ParticipationStatus {
  if (assignments.kind !== "ready") return assignments.kind;
  const reportedHistory = assignments.data.filter((row) => row.has_submission_history);
  return reportedHistory.length === submitted.size
    && reportedHistory.every((row) => submitted.get(row.id) === row.student_id)
    ? "compatible" : "conflict";
}

function ResultsOverview({ assignments, results, submittedCount, status, unreconciled, pending, onReview, onRefresh }: {
  assignments: Read<TeacherAssignmentListItem[]>;
  results: TeacherResultListItem[];
  submittedCount: number;
  status: ParticipationStatus;
  unreconciled: boolean;
  pending: number;
  onReview?: () => void;
  onRefresh: () => void;
}) {
  const [distributionOpen, setDistributionOpen] = useState(false);
  const assignedCount = assignments.kind === "ready" ? assignments.data.length : null;
  const participation = status === "compatible" && assignedCount
    ? Math.round(100 * submittedCount / assignedCount) : null;
  const officialCount = eligibleOfficialResults(results).length;
  const scope = unreconciled ? " (loaded)" : "";

  return (
    <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <section aria-labelledby="teacher-participation-heading" className="min-w-0 rounded-xl border border-border bg-card p-3.5 sm:p-4">
        <h2 id="teacher-participation-heading" className="text-base font-semibold">Participation and grading</h2>
        <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-muted/50 p-2.5 sm:grid-cols-4">
          <div className="flex min-w-0 flex-col">
            <dt className="order-2 text-xs leading-tight text-muted-foreground">Assigned recipients</dt>
            <dd className="font-semibold tabular-nums">{assignedCount ?? (status === "loading" ? "Loading" : "Unavailable")}</dd>
          </div>
          <div className="flex min-w-0 flex-col">
            <dt className="order-2 text-xs leading-tight text-muted-foreground">Submitted recipients{scope}</dt>
            <dd className="font-semibold tabular-nums">{submittedCount}</dd>
          </div>
          <div className="flex min-w-0 flex-col">
            <dt className="order-2 text-xs leading-tight text-muted-foreground">Submissions awaiting grading{scope}</dt>
            <dd className="font-semibold tabular-nums">{pending}</dd>
          </div>
          <div className="flex min-w-0 flex-col">
            <dt className="order-2 text-xs leading-tight text-muted-foreground">Official scores{scope}</dt>
            <dd className="font-semibold tabular-nums">{officialCount}</dd>
          </div>
        </dl>
        {participation !== null ? (
          <div className="mt-3">
            <div className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
              <span>{submittedCount} of {assignedCount} recipients submitted</span>
              <strong className="font-semibold tabular-nums text-foreground">{participation}%</strong>
            </div>
            <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: participation + "%" }} />
            </div>
          </div>
        ) : unreconciled ? (
          <div className="mt-3 rounded-lg border border-border p-2.5 text-xs">
            <p role="status" className="leading-relaxed text-muted-foreground">
              <strong className="font-semibold text-foreground">Results need refreshing.</strong>{" "}
              {status === "conflict" ? "Assignment and submission records do not currently agree."
                : status === "loading" ? "Checking assignment recipients."
                : "Assignment recipients could not be loaded to resolve the earlier mismatch."}{" "}
              Participation percentage is unavailable. Loaded counts reflect the Results snapshot.
            </p>
            {status !== "loading" && (
              <Button type="button" size="sm" variant="outline" className="mt-2 min-h-10" onClick={onRefresh}>
                <RotateCw aria-hidden="true" className="size-4" />
                Refresh results
              </Button>
            )}
          </div>
        ) : (
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            {status === "loading" ? "Loading assignment recipients."
              : status === "unavailable" ? "Assignment recipients could not be loaded. Submission counts are available."
              : "No recipients have been assigned."}
          </p>
        )}
        {onReview && <Button type="button" size="sm" onClick={onReview} className="mt-3 min-h-10">
          {"Review queue (" + pending + (unreconciled ? " loaded)" : ")")}
        </Button>}
      </section>
      <div className="min-w-0">
        <Button type="button" variant="outline" className="min-h-10 w-full justify-between text-primary lg:hidden"
          aria-controls="assessment-score-distribution" aria-expanded={distributionOpen}
          onClick={() => setDistributionOpen((open) => !open)}>
          Official score distribution
          <ChevronDown aria-hidden="true" className={distributionOpen ? "rotate-180" : undefined} />
        </Button>
        <div id="assessment-score-distribution" className={distributionOpen ? "mt-2 lg:mt-0" : "hidden lg:block"}>
          <TeacherScoreDistribution results={results} snapshotOnly={unreconciled} />
        </div>
      </div>
    </div>
  );
}

export function AssessmentResultsListPage({ assessmentId: routeId }: { assessmentId: string }) {
  const auth = useContext(AuthContext);
  const actor = auth?.user;
  const authorized = !auth || (auth.status === "authenticated" && actor?.role === "TEACHER" && !auth.isLoggingOut);
  return (
    <ResultsWorkspace
      key={JSON.stringify([routeId, actor?.id, actor?.role, authorized])}
      assessmentId={parseAssessmentRouteId(routeId)}
      authorized={authorized}
    />
  );
}

function ResultsWorkspace({ assessmentId, authorized }: { assessmentId: number | null; authorized: boolean }) {
  const [results, setResults] = useState<Read<TeacherResultListItem[]>>(LOADING);
  const [metadata, setMetadata] = useState<Read<ManagedAssessmentListItem>>(LOADING);
  const [assignments, setAssignments] = useState<Read<TeacherAssignmentListItem[]>>(LOADING);
  const [requestVersion, setRequestVersion] = useState(0);
  const [reconcilingConflict, setReconcilingConflict] = useState(false);
  const generationRef = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [reviewing, setReviewing] = useState(false);

  function reload() {
    // Invalidate the previous generation immediately, including a response that
    // resolves before React runs the old effect's cleanup.
    generationRef.current++;
    setReconcilingConflict(unreconciled);
    setResults(LOADING);
    setMetadata(LOADING);
    setAssignments(LOADING);
    setRequestVersion((version) => version + 1);
  }

  useEffect(() => {
    if (assessmentId === null || !authorized) return;
    const controller = new AbortController();
    const { signal } = controller;
    const generation = ++generationRef.current;

    function accept<T>(request: Promise<Read<T>>, update: (value: Read<T>) => void) {
      void request.catch(() => UNAVAILABLE).then((value) => {
        if (!signal.aborted && generation === generationRef.current) update(value);
      });
    }

    accept(loadTeacherResults(assessmentId, signal).then((response) => {
      if (!response.ok) return { kind: "unavailable", status: response.status };
      return resultsMatchAssessment(assessmentId, response.data)
        ? { kind: "ready", data: response.data }
        : { kind: "unavailable", status: 502 };
    }), setResults);

    accept(loadManagedAssessments(signal).then((response) => {
      if (!response.ok) return { kind: "unavailable", status: response.status };
      const matches = response.data.filter((row) => row.id === assessmentId);
      return matches.length === 1 ? { kind: "ready", data: matches[0] } : UNAVAILABLE;
    }), setMetadata);

    accept(loadTeacherAssignments(assessmentId, signal).then((response) => {
      if (!response.ok) return { kind: "unavailable", status: response.status };
      return assignmentsAreConsistent(response.data) ? { kind: "ready", data: response.data } : UNAVAILABLE;
    }), setAssignments);

    return () => controller.abort();
  }, [assessmentId, authorized, requestVersion]);

  const rows = results.kind === "ready" ? results.data : null;
  const submitted = new Map(rows?.map((row) => [row.assignment_id, row.student_id]));
  const status = rows ? participationStatus(assignments, submitted) : "loading";
  const unreconciled = status === "conflict" || (reconcilingConflict && status !== "compatible");
  const context = rows && metadata.kind === "ready" ? metadata.data : null;
  const title = context?.title ?? rows?.[0]?.assessment_title;
  const pending = rows?.filter((row) => row.grading_pending).length ?? 0;

  return (
    <div data-assessment-results-workspace className="min-w-0 space-y-4">
      <header className="min-w-0 border-b border-border pb-3">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <Link href="/workspace/assessments" className="inline-flex min-h-8 items-center gap-1.5 rounded-sm text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to assessments
          </Link>
          {title && <span className="border-l border-border pl-3 text-xs text-muted-foreground">Assessment results</span>}
          {context && <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium">{LIFECYCLE_LABELS[context.status]}</span>}
        </div>
        <h1 ref={headingRef} tabIndex={-1} className="min-w-0 text-xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring sm:text-2xl">{title || "Assessment results"}</h1>
        {context ? (
          <ul aria-label="Assessment details" className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs leading-relaxed text-muted-foreground">
            <li className="min-w-0 max-w-full [overflow-wrap:anywhere]">{context.subject}</li>
            <li className="min-w-0 max-w-full [overflow-wrap:anywhere]">{context.grade_level}</li>
            <li>{context.total_points} assessment points</li>
            <li>{releasePolicy(context)}</li>
          </ul>
        ) : rows && (
          <p role="status" className="mt-1 text-sm text-muted-foreground">
            {metadata.kind === "loading" ? "Loading assessment details." : "Assessment details are unavailable. Submitted records are still available."}
          </p>
        )}
        {context?.status === "ARCHIVED" && <p className="mt-1.5 text-xs text-muted-foreground">Archived results are read-only.</p>}
        {rows && !unreconciled && (metadata.kind === "unavailable" || assignments.kind === "unavailable") && (
          <Button type="button" size="sm" variant="outline" className="mt-2 min-h-9" onClick={() => {
            headingRef.current?.focus();
            reload();
          }}>Retry assessment data</Button>
        )}
      </header>
      {!authorized ? <ResultsNotice title="Results unavailable" message="Sign in as a Teacher to open assessment results." />
        : assessmentId === null ? <ResultsNotice title="Assessment unavailable" message="This assessment identifier is invalid." />
        : results.kind === "loading" ? (
          <p role="status" className="flex min-h-20 items-center gap-2 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary" />
            Loading results.
          </p>
        ) : results.kind === "unavailable" ? (
          results.status === 404
            ? <ResultsNotice title="Assessment unavailable" message="This assessment is unavailable or you do not own it." />
            : <ResultsNotice title="Results unavailable" message={resultsLoadError(results.status)}
                onRetry={[401, 403].includes(results.status) ? undefined : () => {
                  headingRef.current?.focus();
                  reload();
                }} />
        ) : reviewing ? (
          <TeacherReviewQueue assessmentId={assessmentId} onExit={() => {
            setReviewing(false);
            headingRef.current?.focus();
            reload();
          }} />
        ) : (
          <>
            <ResultsOverview assignments={assignments} results={results.data} submittedCount={submitted.size}
              status={status} unreconciled={unreconciled} pending={pending}
              onRefresh={() => {
                headingRef.current?.focus();
                reload();
              }}
              onReview={pending > 0 && context && context.status !== "ARCHIVED" ? () => {
                headingRef.current?.focus();
                setReviewing(true);
              } : undefined} />
            <TeacherResultList assessmentId={assessmentId} results={results.data}
              snapshotOnly={unreconciled}
              noAssignments={assignments.kind === "ready" && assignments.data.length === 0}
              releaseMode={context?.result_release_mode}
              resultsReleased={context ? context.results_released_at !== null : undefined} />
          </>
        )}
    </div>
  );
}
