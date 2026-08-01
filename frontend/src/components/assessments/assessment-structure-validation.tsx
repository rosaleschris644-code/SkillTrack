"use client";

import { CircleAlert, CircleCheck, LoaderCircle, ScanSearch } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { AssessmentValidationReport } from "@/lib/assessments/types";

interface AssessmentStructureValidationProps {
  report: AssessmentValidationReport | null;
  error: string | null;
  isPending: boolean;
  isDisabled?: boolean;
  onCheck: () => void;
}

export function AssessmentStructureValidation({
  report,
  error,
  isPending,
  isDisabled = false,
  onCheck,
}: AssessmentStructureValidationProps) {
  return (
    <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">
            Draft structure
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
            Check whether the saved questions and choices form a complete MCQ
            draft. This check does not submit the assessment or change its
            status.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={isPending || isDisabled}
          onClick={onCheck}
          className="h-11 shrink-0 rounded-xl border-sky-300 bg-white px-4 text-sky-950 hover:bg-sky-100 focus-visible:ring-sky-500/30"
        >
          {isPending ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <ScanSearch aria-hidden="true" className="size-4" />
          )}
          {isPending ? "Checking structure…" : "Check draft structure"}
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p>{error}</p>
        </div>
      ) : null}

      {report?.valid ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900"
        >
          <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p>
            <span className="font-semibold">Draft structure is valid.</span>{" "}
            The saved MCQ content passed the current structural checks.
          </p>
        </div>
      ) : null}

      {report && !report.valid ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-amber-950"
        >
          <div className="flex items-start gap-3">
            <CircleAlert
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-semibold">Draft structure needs attention.</p>
              <p className="mt-1 text-sm leading-6">
                Correct the saved content below, then run the check again.
              </p>
            </div>
          </div>
          <ul className="mt-3 list-disc space-y-1 pl-9 text-sm leading-6">
            {report.errors.map((issue, index) => (
              <li
                key={`${issue.code}-${issue.question_id ?? "assessment"}-${issue.choice_id ?? index}`}
              >
                {issue.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
