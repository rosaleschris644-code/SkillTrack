"use client";

import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TeacherIntegrityPanel } from "@/components/assessments/assessment-integrity";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { TeacherRecommendationPanel } from "@/components/assessments/teacher-recommendation-panel";
import { TeacherPendingGradingPanel } from "@/components/assessments/teacher-pending-grading-panel";
import { TeacherResultDetailView } from "@/components/assessments/teacher-result-detail-view";
import { Button } from "@/components/ui/button";
import {
  loadAssessment,
  loadTeacherResultDetail,
  loadTeacherSubmissionResultDetail,
  parseAssessmentRouteId,
} from "@/lib/assessments/client";
import type { AssessmentStatus, TeacherResultDetail } from "@/lib/assessments/types";

const BACK_LINK_CLASS =
  "mt-5 inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-950 outline-none transition hover:bg-amber-100 focus-visible:ring-3 focus-visible:ring-amber-500/30 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40";

function resultLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Reviewing results is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this result. Please try again.";
}

type Phase =
  | { kind: "loading" }
  | { kind: "not-found" }
  | { kind: "error"; message: string }
  | { kind: "ready"; result: TeacherResultDetail };

interface AssessmentResultDetailPageProps {
  assessmentId: string;
  assignmentId: string;
  submissionId?: string;
}

export function AssessmentResultDetailPage(props: AssessmentResultDetailPageProps) {
  // Never carry a previous result's lifecycle permission into another selection.
  return (
    <ResultDetail
      key={`${props.assessmentId}-${props.assignmentId}-${props.submissionId ?? "official"}`}
      {...props}
    />
  );
}

function ResultDetail({
  assessmentId: rawAssessmentId,
  assignmentId: rawAssignmentId,
  submissionId: rawSubmissionId,
}: AssessmentResultDetailPageProps) {
  const assessmentId = parseAssessmentRouteId(rawAssessmentId);
  const assignmentId = parseAssessmentRouteId(rawAssignmentId);
  const submissionId = rawSubmissionId === undefined
    ? undefined
    : parseAssessmentRouteId(rawSubmissionId);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);
  const [lifecycleVersion, setLifecycleVersion] = useState(0);
  const [lifecycle, setLifecycle] = useState<{
    version: number;
    requestVersion: number;
    status: AssessmentStatus | null;
  } | null>(null);

  useEffect(() => {
    if (!assessmentId || !assignmentId || (rawSubmissionId !== undefined && !submissionId)) return;
    const controller = new AbortController();
    void loadAssessment(assessmentId, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        setLifecycle({
          version: lifecycleVersion,
          requestVersion,
          status: response.ok && response.data.id === assessmentId ? response.data.status : null,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLifecycle({ version: lifecycleVersion, requestVersion, status: null });
        }
      });
    return () => controller.abort();
  }, [assessmentId, assignmentId, rawSubmissionId, submissionId, lifecycleVersion, requestVersion]);

  useEffect(() => {
    const recheck = () => setLifecycleVersion((value) => value + 1);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

  const lifecycleLoaded = lifecycle?.version === lifecycleVersion && lifecycle.requestVersion === requestVersion;
  const mutationsAllowed = lifecycleLoaded && (lifecycle.status === "PUBLISHED" || lifecycle.status === "CLOSED");

  useEffect(() => {
    if (
      !assessmentId ||
      !assignmentId ||
      (rawSubmissionId !== undefined && !submissionId)
    ) {
      return;
    }

    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void (submissionId
      ? loadTeacherSubmissionResultDetail(
          assessmentId,
          submissionId,
          controller.signal,
        )
      : loadTeacherResultDetail(
          assessmentId,
          assignmentId,
          controller.signal,
        ))
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (
          result.ok &&
          result.data.assessment_id === assessmentId &&
          result.data.assignment_id === assignmentId &&
          (!submissionId || result.data.id === submissionId)
        ) {
          setPhase({ kind: "ready", result: result.data });
        } else if (result.status === 404) {
          setPhase({ kind: "not-found" });
        } else if (result.ok) {
          setPhase({ kind: "not-found" });
        } else {
          setPhase({ kind: "error", message: resultLoadError(result.status) });
        }
      })
      .catch(() => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        setPhase({ kind: "error", message: resultLoadError(0) });
      });

    return () => controller.abort();
  }, [assessmentId, assignmentId, rawSubmissionId, requestVersion, submissionId]);

  const backHref = assessmentId
    ? `/workspace/assessments/assign/${assessmentId}/results`
    : "/workspace/assessments/assign";

  let content: React.ReactNode;
  if (
    !assessmentId ||
    !assignmentId ||
    (rawSubmissionId !== undefined && !submissionId)
  ) {
    content = (
      <section
        data-result-detail-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Result unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This result is unavailable.
            </p>
          </div>
        </div>
        <Link href={backHref} className={BACK_LINK_CLASS}>
          Back to results
        </Link>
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
        Loading result.
      </div>
    );
  } else if (phase.kind === "not-found") {
    content = (
      <section
        data-result-detail-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Result unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This result is unavailable, not yet submitted, or you do not
              own this assessment.
            </p>
          </div>
        </div>
        <Link href={backHref} className={BACK_LINK_CLASS}>
          Back to results
        </Link>
      </section>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-result-detail-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Result unavailable</h2>
            <p className="mt-1 text-sm leading-6">{phase.message}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            setPhase({ kind: "loading" });
            setRequestVersion((value) => value + 1);
          }}
          className="mt-5 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  } else {
    content = (
      <>
        <TeacherResultDetailView result={phase.result} />
        {!mutationsAllowed ? (
          <div className="mt-4 text-sm text-muted-foreground" role="status">
            {!lifecycleLoaded ? "Checking assessment status. Changes are unavailable until confirmed."
              : lifecycle.status === "ARCHIVED" ? "Archived assessments are read-only."
              : lifecycle.status === null ? "Assessment status could not be confirmed. Results remain read-only."
              : "Recommendation and grading changes are unavailable for this assessment status."}
            {lifecycleLoaded && lifecycle.status === null ? (
              <Button type="button" variant="outline" className="ml-3" onClick={() => setLifecycleVersion((value) => value + 1)}>
                Retry assessment status
              </Button>
            ) : null}
          </div>
        ) : null}
        {phase.result.assessment_id === assessmentId && phase.result.assignment_id === assignmentId
          && (!submissionId || phase.result.id === submissionId) ? (
            <TeacherIntegrityPanel assessmentId={assessmentId} submissionId={phase.result.id} />
          ) : null}
        {phase.result.grading_pending ? (
          // Keep unsaved grading state mounted during status revalidation,
          // but neither expose nor enable any of its controls until confirmed.
          <fieldset hidden={!mutationsAllowed} disabled={!mutationsAllowed} className="min-w-0">
            <TeacherPendingGradingPanel
              assessmentId={assessmentId as number}
              result={phase.result}
              onResultChange={(result) => setPhase({ kind: "ready", result })}
              onReload={() => {
                setPhase({ kind: "loading" });
                setRequestVersion((value) => value + 1);
              }}
            />
          </fieldset>
        ) : (
          <TeacherRecommendationPanel
            mutationsAllowed={mutationsAllowed}
            assessmentId={assessmentId as number}
            {...(submissionId
              ? { submissionId }
              : { assignmentId: assignmentId as number })}
          />
        )}
      </>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Results review"
      title={
        phase.kind === "ready" ? phase.result.assessment_title : "Result"
      }
      description="Review this student's score and skill breakdown."
      backHref={backHref}
      backLabel="Back to results"
    >
      {content}
    </AssessmentPageShell>
  );
}
