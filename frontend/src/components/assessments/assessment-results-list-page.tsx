"use client";

import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { TeacherResultList } from "@/components/assessments/teacher-result-list";
import { TeacherReviewQueue } from "@/components/assessments/teacher-review-queue";
import { TeacherScoreDistribution } from "@/components/assessments/teacher-score-distribution";
import { Button } from "@/components/ui/button";
import {
  loadManagedAssessments,
  loadTeacherResults,
  parseAssessmentRouteId,
} from "@/lib/assessments/client";
import type { TeacherResultListItem } from "@/lib/assessments/types";

const BACK_LINK_CLASS =
  "mt-5 inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-950 outline-none transition hover:bg-amber-100 focus-visible:ring-3 focus-visible:ring-amber-500/30 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40";

function resultsLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Reviewing results is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this assessment's results. Please try again.";
}

type Phase =
  | { kind: "loading" }
  | { kind: "not-found" }
  | { kind: "error"; message: string }
  | { kind: "ready"; results: TeacherResultListItem[] };

interface AssessmentResultsListPageProps {
  assessmentId: string;
}

export function AssessmentResultsListPage({
  assessmentId: rawAssessmentId,
}: AssessmentResultsListPageProps) {
  const assessmentId = parseAssessmentRouteId(rawAssessmentId);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [title, setTitle] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);
  const [reviewing, setReviewing] = useState(false);

  useEffect(() => {
    if (!assessmentId) {
      return;
    }

    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    // The title lookup is ancillary: a failure or miss there must never hide
    // an already-loaded results list, so it is fetched separately and its
    // own outcome never overrides `phase`.
    void Promise.allSettled([
      loadTeacherResults(assessmentId, controller.signal),
      loadManagedAssessments(controller.signal),
    ]).then(([resultsSettled, metadataSettled]) => {
      if (controller.signal.aborted || generationRef.current !== generation) {
        return;
      }

      if (resultsSettled.status === "rejected") {
        setPhase({ kind: "error", message: resultsLoadError(0) });
      } else {
        const resultsResult = resultsSettled.value;
        if (!resultsResult.ok) {
          setPhase(
            resultsResult.status === 404
              ? { kind: "not-found" }
              : { kind: "error", message: resultsLoadError(resultsResult.status) },
          );
        } else {
          setPhase({ kind: "ready", results: resultsResult.data });
        }
      }

      if (metadataSettled.status === "fulfilled" && metadataSettled.value.ok) {
        const found = metadataSettled.value.data.find(
          (item) => item.id === assessmentId,
        );
        setTitle(found?.title ?? null);
      }
    });

    return () => controller.abort();
  }, [assessmentId, requestVersion]);

  let content: React.ReactNode;
  if (!assessmentId) {
    content = (
      <section
        data-results-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Assessment unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This assessment is unavailable.
            </p>
          </div>
        </div>
        <Link href="/workspace/assessments" className={BACK_LINK_CLASS}>
          Back to assessments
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
        Loading results.
      </div>
    );
  } else if (phase.kind === "not-found") {
    content = (
      <section
        data-results-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Assessment unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This assessment is unavailable or you do not own it.
            </p>
          </div>
        </div>
        <Link href="/workspace/assessments" className={BACK_LINK_CLASS}>
          Back to assessments
        </Link>
      </section>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-results-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Results unavailable</h2>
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
      reviewing ? (
        <TeacherReviewQueue assessmentId={assessmentId} onExit={() => {
          setReviewing(false);
          setPhase({ kind: "loading" });
          setRequestVersion((value) => value + 1);
        }} />
      ) : (
        <>
          <TeacherScoreDistribution results={phase.results} />
          {phase.results.some((result) => result.grading_pending) ? (
            <Button className="mb-5" onClick={() => setReviewing(true)}>
              Review queue ({phase.results.filter((result) => result.grading_pending).length})
            </Button>
          ) : null}
          <TeacherResultList assessmentId={assessmentId} results={phase.results} />
        </>
      )
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Results review"
      title={title ?? `Assessment #${assessmentId ?? "?"} results`}
      description="Review submitted results for the students assigned to this assessment."
      backHref="/workspace/assessments"
      backLabel="Back to assessments"
    >
      {content}
    </AssessmentPageShell>
  );
}
