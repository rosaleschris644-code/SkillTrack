"use client";

import { CalendarClock, FilePlus2, Pencil, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AssessmentStatusBadge } from "@/components/assessments/assessment-status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAssessmentList } from "@/lib/assessments/client";
import type { AssessmentListItem } from "@/lib/assessments/types";

function listError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assessment authoring is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your assessment drafts. Please try again.";
}

function formatUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function AssessmentListSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Loading assessment drafts.</span>
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="rounded-2xl border border-sky-100 bg-white p-5"
        >
          <Skeleton className="h-5 w-2/3 bg-sky-100" />
          <Skeleton className="mt-3 h-4 w-1/3 bg-slate-100" />
          <Skeleton className="mt-6 h-10 w-full bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

function AssessmentCard({ assessment }: { assessment: AssessmentListItem }) {
  return (
    <Card className="gap-0 rounded-2xl border border-sky-100 bg-white py-0 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] ring-0">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <AssessmentStatusBadge />
              <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                {assessment.subject}
              </span>
            </div>
            <h2 className="mt-3 break-words text-xl font-semibold tracking-tight text-slate-950">
              {assessment.title}
            </h2>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
              {assessment.grade_level ? (
                <span>Grade level: {assessment.grade_level}</span>
              ) : null}
              {assessment.duration_minutes ? (
                <span>{assessment.duration_minutes} minutes</span>
              ) : null}
              <span>
                {assessment.question_count} {assessment.question_count === 1 ? "question" : "questions"}
              </span>
              <span>{assessment.total_points} total points</span>
            </div>
          </div>
          <Link
            href={`/workspace/assessments/${assessment.id}/edit`}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30"
          >
            <Pencil aria-hidden="true" className="size-4" />
            Edit metadata
          </Link>
        </div>
        <p className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
          <CalendarClock aria-hidden="true" className="size-4" />
          Last updated {formatUpdatedAt(assessment.updated_at)}
        </p>
      </CardContent>
    </Card>
  );
}

export function AssessmentList() {
  const [items, setItems] = useState<AssessmentListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadAssessmentList(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok) {
          setItems(result.data);
        } else {
          setError(listError(result.status));
        }
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError") ||
          generationRef.current !== generation
        ) {
          return;
        }
        setError(listError(0));
      });

    return () => controller.abort();
  }, [requestVersion]);

  if (error) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900"
      >
        <h2 className="text-lg font-semibold">Assessment drafts unavailable</h2>
        <p className="mt-2 text-sm leading-6">{error}</p>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            setItems(null);
            setError(null);
            setRequestVersion((value) => value + 1);
          }}
          className="mt-5 h-11 rounded-xl border-red-200 bg-white px-4 text-red-900 hover:bg-red-100"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  }

  if (items === null) return <AssessmentListSkeleton />;

  if (items.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-sky-300 bg-white px-6 py-12 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
          <FilePlus2 aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-slate-950 sm:text-2xl">
          Create your first assessment draft.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-600">
          Start with the assessment details. Questions and answer choices will
          be added in a separate authoring milestone.
        </p>
        <Link
          href="/workspace/assessments/new"
          className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30"
        >
          <FilePlus2 aria-hidden="true" className="size-4" />
          Create assessment
        </Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="assessment-drafts-heading">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-sky-800">Owned drafts</p>
          <h2
            id="assessment-drafts-heading"
            className="mt-1 text-xl font-semibold text-slate-950"
          >
            Your assessment drafts
          </h2>
        </div>
        <p className="text-sm text-slate-500">
          {items.length} {items.length === 1 ? "draft" : "drafts"}
        </p>
      </div>
      <div className="mt-4 space-y-4">
        {items.map((assessment) => (
          <AssessmentCard key={assessment.id} assessment={assessment} />
        ))}
      </div>
    </section>
  );
}
