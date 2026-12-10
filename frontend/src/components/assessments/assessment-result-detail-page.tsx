"use client";

import { ArrowLeft, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useContext, useEffect, useRef, useState } from "react";

import { TeacherIntegrityPanel } from "@/components/assessments/assessment-integrity";
import { TeacherPendingGradingPanel } from "@/components/assessments/teacher-pending-grading-panel";
import { TeacherRecommendationPanel } from "@/components/assessments/teacher-recommendation-panel";
import { TeacherResultDetailView } from "@/components/assessments/teacher-result-detail-view";
import { isFinalizedRecommendationResult } from "@/components/assessments/use-recommendation-review";
import { AuthContext } from "@/components/auth/auth-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  loadAssessment,
  loadTeacherResultDetail,
  loadTeacherSubmissionResultDetail,
  parseAssessmentRouteId,
} from "@/lib/assessments/client";
import { matchesResultIdentity, type ResultIdentity } from "@/lib/assessments/teacher-grading-result";
import type { AssessmentStatus, TeacherResultDetail } from "@/lib/assessments/types";

function resultLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "This result is unavailable or you do not have access to it.";
  if (status === 502) return "SkillTrack could not verify the result response. Please try again.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load this result. Please try again.";
}

type Phase =
  | { kind: "loading" }
  | { kind: "not-found" }
  | { kind: "error"; status: number }
  | { kind: "ready"; result: TeacherResultDetail };

interface AssessmentResultDetailPageProps {
  assessmentId: string;
  assignmentId: string;
  submissionId?: string;
}

export function AssessmentResultDetailPage(props: AssessmentResultDetailPageProps) {
  const auth = useContext(AuthContext);
  if (auth?.status !== "authenticated" || auth.isLoggingOut || auth.user?.role !== "TEACHER") {
    return null;
  }

  const assessmentId = parseAssessmentRouteId(props.assessmentId);
  const assignmentId = parseAssessmentRouteId(props.assignmentId);
  const submissionId = props.submissionId === undefined
    ? undefined
    : parseAssessmentRouteId(props.submissionId);
  const backHref = assessmentId
    ? `/workspace/assessments/assign/${assessmentId}/results`
    : "/workspace/assessments/assign";

  return (
    <div className="min-w-0 space-y-3">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[1.75rem]">
          Individual result
        </h1>
        <Link href={backHref} className={buttonVariants({ variant: "outline", className: "min-h-10" })}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to results
        </Link>
      </header>
      {assessmentId && assignmentId && submissionId !== null ? (
        <ResultDetail
          key={JSON.stringify([auth.user.id, assessmentId, assignmentId, submissionId])}
          assessmentId={assessmentId}
          assignmentId={assignmentId}
          submissionId={submissionId}
        />
      ) : (
        <ResultUnavailable message="This result link is invalid." />
      )}
    </div>
  );
}

function ResultUnavailable({ message, onRetry, focusHeading }: {
  message: string;
  onRetry?: () => void;
  focusHeading?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  return (
    <section
      data-result-detail-unavailable
      role="alert"
      className="rounded-xl border border-border bg-card px-4 py-3 md:px-5"
    >
      <h2 ref={heading} tabIndex={focusHeading ? -1 : undefined} className="font-semibold">Result unavailable</h2>
      <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      {onRetry ? (
        <Button type="button" variant="outline" className="mt-3 min-h-10" onClick={onRetry}>
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      ) : null}
    </section>
  );
}

function ResultDetail({
  assessmentId,
  assignmentId,
  submissionId,
}: {
  assessmentId: number;
  assignmentId: number;
  submissionId?: number;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const acceptedIdentityRef = useRef<ResultIdentity | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);
  const resultRequest = useRef<AbortController | null>(null);
  const accessDenied = useRef(false);
  const [lifecycleVersion, setLifecycleVersion] = useState(0);
  const lifecycleGeneration = useRef(0);
  const [lifecycle, setLifecycle] = useState<{
    version: number;
    requestVersion: number;
    status: AssessmentStatus | null;
  } | null>(null);

  const isResultAccessDenied = useCallback(() => accessDenied.current, []);
  const denyAccess = useCallback((status: number) => {
    if (accessDenied.current) return;
    accessDenied.current = true;
    resultRequest.current?.abort();
    setPhase({ kind: "error", status });
  }, []);
  const recheckLifecycle = useCallback(() => {
    if (!accessDenied.current) setLifecycleVersion(++lifecycleGeneration.current);
  }, []);

  useEffect(() => {
    if (accessDenied.current) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && !accessDenied.current &&
      lifecycleGeneration.current === lifecycleVersion;
    void loadAssessment(assessmentId, controller.signal)
      .then((response) => {
        if (!current()) return;
        if (response.status === 401 || response.status === 403) {
          denyAccess(response.status);
          return;
        }
        setLifecycle({
          version: lifecycleVersion,
          requestVersion,
          status: response.ok && response.data.id === assessmentId ? response.data.status : null,
        });
      })
      .catch(() => {
        if (current()) {
          setLifecycle({ version: lifecycleVersion, requestVersion, status: null });
        }
      });
    return () => controller.abort();
  }, [assessmentId, denyAccess, lifecycleVersion, requestVersion]);

  useEffect(() => {
    window.addEventListener("focus", recheckLifecycle);
    return () => window.removeEventListener("focus", recheckLifecycle);
  }, [recheckLifecycle]);

  useEffect(() => {
    if (accessDenied.current) return;
    const controller = new AbortController();
    resultRequest.current = controller;
    const generation = ++generationRef.current;
    const currentRequest = () => !controller.signal.aborted && !accessDenied.current &&
      generationRef.current === generation;
    // Once a result has been accepted, reload that exact attempt even on the legacy URL.
    const expectedIdentity = acceptedIdentityRef.current;
    const selectedSubmissionId = expectedIdentity?.id ?? submissionId;

    void (selectedSubmissionId
      ? loadTeacherSubmissionResultDetail(assessmentId, selectedSubmissionId, controller.signal)
      : loadTeacherResultDetail(assessmentId, assignmentId, controller.signal))
      .then((response) => {
        if (!currentRequest()) return;
        if (response.ok) {
          const result = response.data;
          if (expectedIdentity && !matchesResultIdentity(expectedIdentity, result)) {
            setPhase({ kind: "error", status: 502 });
          } else if (result.assessment_id === assessmentId && result.assignment_id === assignmentId &&
            (selectedSubmissionId === undefined || result.id === selectedSubmissionId)) {
            const { assessment_id, assignment_id, id, student_id, attempt_number } = result;
            acceptedIdentityRef.current = { assessment_id, assignment_id, id, student_id, attempt_number };
            setPhase({ kind: "ready", result });
          } else {
            setPhase({ kind: "not-found" });
          }
        } else if (response.status === 401 || response.status === 403) {
          denyAccess(response.status);
        } else {
          setPhase(response.status === 404
            ? { kind: "not-found" }
            : { kind: "error", status: response.status });
        }
      })
      .catch(() => {
        if (currentRequest()) setPhase({ kind: "error", status: 0 });
      });

    return () => controller.abort();
  }, [assessmentId, assignmentId, denyAccess, requestVersion, submissionId]);

  function reload() {
    if (accessDenied.current) return;
    generationRef.current++;
    setPhase({ kind: "loading" });
    recheckLifecycle();
    setRequestVersion((value) => value + 1);
  }

  if (phase.kind === "loading") {
    return (
      <div role="status" className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-4 text-sm text-muted-foreground">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary motion-reduce:animate-none" />
        Loading result.
      </div>
    );
  }
  if (phase.kind === "not-found") {
    return <ResultUnavailable message="This result is unavailable or you do not have access to it." />;
  }
  if (phase.kind === "error") {
    const { status } = phase;
    const denied = status === 401 || status === 403;
    return <ResultUnavailable message={resultLoadError(status)} focusHeading={denied} onRetry={denied ? undefined : reload} />;
  }

  const { result } = phase;
  const lifecycleLoaded = lifecycle?.version === lifecycleVersion && lifecycle.requestVersion === requestVersion;
  const mutationsAllowed = lifecycleLoaded && (lifecycle.status === "PUBLISHED" || lifecycle.status === "CLOSED");
  function acceptGradingResult(updated: TeacherResultDetail) {
    if (accessDenied.current || !matchesResultIdentity(result, updated)) return false;
    setPhase((current) => current.kind === "ready" && current.result === result
      ? { kind: "ready", result: updated }
      : current);
    return true;
  }

  function hideUnavailableResult(status: number) {
    if (status === 401 || status === 403) {
      denyAccess(status);
      return;
    }
    setPhase((current) => {
      if (current.kind !== "ready" || current.result !== result) return current;
      return status === 404 ? { kind: "not-found" } : { kind: "error", status };
    });
  }

  return (
    <>
      <TeacherResultDetailView
        result={result}
        beforeEvidence={
          <>
            {!mutationsAllowed ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border px-3 py-2.5 text-sm text-muted-foreground">
                <p role="status">
                  {!lifecycleLoaded ? "Checking assessment status. Changes are unavailable until confirmed."
                    : lifecycle.status === "ARCHIVED" ? "Archived assessments are read-only."
                    : lifecycle.status === null ? "Assessment status could not be confirmed. Results remain read-only."
                    : "Recommendation and grading changes are unavailable for this assessment status."}
                </p>
                {lifecycleLoaded && lifecycle.status === null ? (
                  <Button type="button" variant="outline" onClick={recheckLifecycle}>
                    Retry assessment status
                  </Button>
                ) : null}
              </div>
            ) : null}
            {result.grading_pending ? (
              <TeacherPendingGradingPanel
                assessmentId={assessmentId}
                result={result}
                onResultChange={acceptGradingResult}
                onResultUnavailable={hideUnavailableResult}
                mutationsAllowed={mutationsAllowed}
                hideReadOnlyGrading
              />
            ) : null}
            {isFinalizedRecommendationResult(result) ? (
              <TeacherRecommendationPanel key={result.id} result={result}
                mutationsAllowed={mutationsAllowed} onResultUnavailable={hideUnavailableResult}
                onCheckLifecycle={recheckLifecycle} isResultAccessDenied={isResultAccessDenied} />
            ) : null}
          </>
        }
      />
      <TeacherIntegrityPanel assessmentId={assessmentId} submissionId={result.id} />
    </>
  );
}
