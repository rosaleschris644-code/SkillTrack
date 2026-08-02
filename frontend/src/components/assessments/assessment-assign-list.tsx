"use client";

import { ClipboardList, LineChart, RotateCw, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAssignableAssessments } from "@/lib/assessments/client";
import type { AssignableAssessmentListItem } from "@/lib/assessments/types";

function listError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assigning students is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your assignable assessments. Please try again.";
}

function AssignableAssessmentListSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Loading assignable assessments.</span>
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

function AssignableAssessmentCard({
  assessment,
}: {
  assessment: AssignableAssessmentListItem;
}) {
  return (
    <Card className="gap-0 rounded-2xl border border-sky-100 bg-white py-0 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] ring-0">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {assessment.subject}
            </span>
            <h2 className="mt-3 break-words text-xl font-semibold tracking-tight text-slate-950">
              {assessment.title}
            </h2>
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <Users aria-hidden="true" className="size-4" />
              {assessment.assigned_student_count}{" "}
              {assessment.assigned_student_count === 1
                ? "student assigned"
                : "students assigned"}
            </p>
          </div>
          <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto">
            <Link
              id={`assignable-assessment-${assessment.id}-manage`}
              href={`/workspace/assessments/assign/${assessment.id}`}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:w-auto"
            >
              <ClipboardList aria-hidden="true" className="size-4" />
              Manage assignments
              <span className="sr-only"> for {assessment.title}</span>
            </Link>
            <Link
              id={`assignable-assessment-${assessment.id}-results`}
              href={`/workspace/assessments/assign/${assessment.id}/results`}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:w-auto"
            >
              <LineChart aria-hidden="true" className="size-4" />
              Review results
              <span className="sr-only"> for {assessment.title}</span>
            </Link>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function AssessmentAssignList() {
  const [items, setItems] = useState<AssignableAssessmentListItem[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadAssignableAssessments(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok) {
          setItems(result.data);
          setError(null);
        } else {
          setError(listError(result.status));
        }
      })
      .catch(() => {
        if (
          controller.signal.aborted ||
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
        id="assessment-assign-list-error"
        role="alert"
        tabIndex={-1}
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300"
      >
        <h2 className="text-lg font-semibold">
          Assignable assessments unavailable
        </h2>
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

  if (items === null) return <AssignableAssessmentListSkeleton />;

  if (items.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-sky-300 bg-white px-6 py-12 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
          <ClipboardList aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-slate-950 sm:text-2xl">
          No published assessments yet.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-600">
          Publish an assessment draft before assigning it to students.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="assignable-assessments-heading">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-sky-800">
            Your published assessments
          </p>
          <h2
            id="assignable-assessments-heading"
            className="mt-1 text-xl font-semibold text-slate-950"
          >
            Assignable assessments
          </h2>
        </div>
        <p className="text-sm text-slate-500">
          {items.length} {items.length === 1 ? "assessment" : "assessments"}
        </p>
      </div>
      <div className="mt-4 space-y-4">
        {items.map((assessment) => (
          <AssignableAssessmentCard key={assessment.id} assessment={assessment} />
        ))}
      </div>
    </section>
  );
}
