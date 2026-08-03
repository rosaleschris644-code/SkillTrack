"use client";

import {
  ClipboardCheck,
  ClipboardList,
  FileText,
  RotateCw,
  Sparkles,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { loadTeacherDashboardSummary } from "@/lib/assessments/client";
import type { TeacherDashboardSummary } from "@/lib/assessments/types";

function OpenAssessmentsAction() {
  return (
    <Link
      id="teacher-dashboard-summary-open-assessments"
      href="/workspace/assessments"
      className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30"
    >
      <ClipboardList aria-hidden="true" className="size-4" />
      Open assessments
    </Link>
  );
}

function summaryError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "This summary is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your workspace summary. Please try again.";
}

function TeacherDashboardSummarySkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <span className="sr-only">Loading your workspace summary.</span>
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="rounded-2xl border border-sky-100 bg-white p-5">
          <Skeleton className="h-4 w-1/2 bg-sky-100" />
          <Skeleton className="mt-3 h-8 w-1/3 bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ "aria-hidden"?: boolean; className?: string }>;
  label: string;
  value: number;
}) {
  return (
    <Card className="gap-0 rounded-2xl border border-sky-100 bg-white py-0 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] ring-0">
      <CardContent className="flex items-start gap-3 p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-800 ring-1 ring-sky-100">
          <Icon aria-hidden className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-2xl font-semibold tracking-tight text-slate-950">
            {value}
          </p>
          <p className="mt-1 text-sm leading-5 text-slate-600">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export function TeacherDashboardSummaryPanel() {
  const [summary, setSummary] = useState<TeacherDashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadTeacherDashboardSummary(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok) {
          setSummary(result.data);
          setError(null);
        } else {
          setError(summaryError(result.status));
        }
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          generationRef.current !== generation ||
          (reason instanceof DOMException && reason.name === "AbortError")
        ) {
          return;
        }
        setError(summaryError(0));
      });

    return () => controller.abort();
  }, [requestVersion]);

  if (error) {
    return (
      <section
        id="teacher-dashboard-summary-error"
        role="alert"
        tabIndex={-1}
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300"
      >
        <h2 className="text-lg font-semibold">Workspace summary unavailable</h2>
        <p className="mt-2 text-sm leading-6">{error}</p>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            setSummary(null);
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

  if (summary === null) return <TeacherDashboardSummarySkeleton />;

  const hasAnyData = summary.assessments_total > 0;

  if (!hasAnyData) {
    return (
      <section className="rounded-2xl border border-dashed border-sky-300 bg-white px-6 py-12 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
          <FileText aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-slate-950 sm:text-2xl">
          No assessments yet.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-600">
          Once you create and assign an assessment, your workspace summary will
          appear here.
        </p>
        <OpenAssessmentsAction />
      </section>
    );
  }

  return (
    <section aria-labelledby="teacher-dashboard-summary-heading">
      <h2
        id="teacher-dashboard-summary-heading"
        className="sr-only"
      >
        Your workspace summary
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          icon={FileText}
          label={`Assessments (${summary.assessments_draft} draft, ${summary.assessments_published} published)`}
          value={summary.assessments_total}
        />
        <SummaryCard
          icon={Users}
          label="Students assigned"
          value={summary.assignments_total}
        />
        <SummaryCard
          icon={ClipboardCheck}
          label="Submitted results"
          value={summary.submissions_total}
        />
        <SummaryCard
          icon={Sparkles}
          label="Recommendations awaiting review"
          value={summary.recommendations_pending}
        />
      </div>
      <OpenAssessmentsAction />
    </section>
  );
}
