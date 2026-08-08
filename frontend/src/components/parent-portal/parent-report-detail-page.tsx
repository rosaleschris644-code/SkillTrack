"use client";

import { Award, CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { loadParentReportRequestDetail } from "@/lib/parent-portal/client";
import { parsePositiveResourceId } from "@/lib/resource-id";
import type { ParentReportRequestDetail } from "@/lib/parent-portal/types";

function describeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Reports are available only to parents.";
  if (status === 404) {
    return "This report request is unavailable or does not belong to you.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this report request. Please try again.";
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; detail: ParentReportRequestDetail };

interface ParentReportDetailPageProps {
  requestId: string;
}

export function ParentReportDetailPage({
  requestId: rawRequestId,
}: ParentReportDetailPageProps) {
  const requestId = parsePositiveResourceId(rawRequestId);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const effectiveKey = `${requestId}::${reloadKey}`;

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

    void loadParentReportRequestDetail(requestId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setPhase(
          result.ok
            ? { kind: "loaded", detail: result.data }
            : { kind: "error", message: describeError(result.status) },
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPhase({ kind: "error", message: describeError(0) });
      });

    return () => controller.abort();
  }, [requestId, reloadKey]);

  let content: React.ReactNode;
  if (!requestId) {
    content = (
      <section
        data-report-request-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Report request unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This report request is unavailable or does not belong to you.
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
        className="flex min-h-48 items-center justify-center rounded-2xl border border-sky-100 bg-white text-sm text-slate-600"
      >
        <LoaderCircle
          aria-hidden="true"
          className="mr-2 size-5 animate-spin text-sky-700"
        />
        Loading report request.
      </div>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-report-request-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Report request unavailable</h2>
            <p className="mt-1 text-sm leading-6">{phase.message}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => setReloadKey((value) => value + 1)}
          className="mt-5 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  } else if (phase.detail.status !== "APPROVED" || !phase.detail.report) {
    const isPending = phase.detail.status === "PENDING";
    content = (
      <div
        data-report-request-status={phase.detail.status}
        className="rounded-2xl border border-sky-100 bg-white p-8 text-center"
      >
        <span
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
            isPending
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {isPending ? "Pending" : "Rejected"}
        </span>
        <p className="mt-4 text-sm leading-6 text-slate-600">
          {isPending
            ? "Your teacher has not yet reviewed this request. Check back later."
            : "This request was not approved. The report is not available."}
        </p>
      </div>
    );
  } else {
    const { report } = phase.detail;
    content = (
      <div>
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7">
          <p className="text-sm text-slate-500">
            {report.learner.first_name} {report.learner.last_name}
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
            {report.assessment_title}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Submitted {formatDate(report.submitted_at)}
          </p>

          <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-100 pt-6">
            <div>
              <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Earned
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-slate-950">
                {report.earned_points}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Possible
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-slate-950">
                {report.total_points}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Percentage
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-slate-950">
                {report.percentage}%
              </dd>
            </div>
          </dl>
        </div>

        {report.skill_breakdown.length > 0 ? (
          <section aria-labelledby="skill-breakdown-heading" className="mt-6">
            <h2
              id="skill-breakdown-heading"
              className="flex items-center gap-2 text-lg font-semibold text-slate-950"
            >
              <Award aria-hidden="true" className="size-5 text-sky-800" />
              Skill breakdown
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {report.skill_breakdown.map((entry) => (
                <Card
                  key={entry.skill_id}
                  className="gap-0 rounded-2xl border border-sky-100 bg-white py-0"
                >
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-slate-950">
                        {entry.skill_name}
                      </h3>
                      <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900">
                        {entry.level}
                      </span>
                    </div>
                    <p className="mt-3 text-sm text-slate-600">
                      {entry.earned} of {entry.possible} points (
                      {entry.percentage}%)
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        ) : null}

        {report.recommendation ? (
          <section aria-labelledby="recommendation-heading" className="mt-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="recommendation-heading"
                className="flex items-center gap-2 text-lg font-semibold text-slate-950"
              >
                <Award aria-hidden="true" className="size-5 text-sky-800" />
                Teacher recommendation
              </h2>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">
                {report.recommendation.is_teacher_revised
                  ? "Teacher revised"
                  : "Teacher reviewed"}
              </span>
            </div>
            <Card className="mt-4 gap-0 rounded-2xl border border-sky-100 bg-white py-0">
              <CardContent className="p-5 sm:p-6">
                <p className="text-sm leading-6 text-slate-700">
                  {report.recommendation.content.summary}
                </p>

                {report.recommendation.content.strengths.length > 0 ? (
                  <div className="mt-4">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Strengths
                    </h3>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                      {report.recommendation.content.strengths.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {report.recommendation.content.focus_areas.length > 0 ? (
                  <div className="mt-4">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Focus areas
                    </h3>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                      {report.recommendation.content.focus_areas.map(
                        (item) => (
                          <li key={item}>{item}</li>
                        ),
                      )}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-4">
                  <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Recommended actions
                  </h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                    {report.recommendation.content.recommended_actions.map(
                      (item) => (
                        <li key={item}>{item}</li>
                      ),
                    )}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Report request"
      title={
        phase.kind === "loaded"
          ? phase.detail.assessment_title
          : "Report request"
      }
      description="Review your report request and, once approved, the learner's teacher-reviewed result."
      backHref="/workspace/reports"
      backLabel="Back to reports"
    >
      {content}
      <Link
        href="/workspace/reports"
        className="mt-8 inline-flex min-h-11 items-center justify-center rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30"
      >
        Back to reports
      </Link>
    </AssessmentPageShell>
  );
}
