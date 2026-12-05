"use client";

import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  ScanSearch,
  Send,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type { AssessmentValidationReport } from "@/lib/assessments/types";

interface AssessmentStructureValidationProps {
  report: AssessmentValidationReport | null;
  error: string | null;
  isPending: boolean;
  isDisabled?: boolean;
  onCheck: () => void;
  onPublish: () => void;
  isPublishing: boolean;
  publishReport: AssessmentValidationReport | null;
  publishError: string | null;
  onReviewQuestion?: (questionId: number) => void;
}

function issueLabel(code: string): string | null {
  if (code === "question_skill.incompatible_curriculum_offering") {
    return "Curriculum Skill mismatch";
  }
  if (code === "question.missing_skill") return "Missing Skill";
  if (code === "question_skill.inactive") return "Inactive Skill";
  return null;
}

export function AssessmentStructureValidation({
  report,
  error,
  isPending,
  isDisabled = false,
  onCheck,
  onPublish,
  isPublishing,
  publishReport,
  publishError,
  onReviewQuestion,
}: AssessmentStructureValidationProps) {
  // A rejected publish returns the same report shape, so the newer publish
  // result simply supersedes any earlier structure-check result.
  const visibleReport = publishReport ?? report;
  const visibleError = publishError ?? error;

  return (
    <section aria-labelledby="assessment-publish-heading"
      className="scroll-mt-24 rounded-2xl border border-sky-200 bg-sky-50/70 p-5 sm:p-6 dark:border-sky-900/50 dark:bg-sky-950/20">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="assessment-publish-heading" className="text-lg font-semibold text-foreground">
            Publish readiness
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            Check the saved questions and choices before publishing. This check
            does not publish the assessment or change its status.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={isPending || isPublishing || isDisabled}
            onClick={onCheck}
            className="h-11 shrink-0 rounded-xl px-4 focus-visible:ring-sky-500/30 disabled:border-border enabled:border-sky-300 enabled:bg-white enabled:text-sky-950 enabled:hover:bg-sky-100 dark:enabled:border-sky-800/60 dark:enabled:bg-card dark:enabled:text-sky-100 dark:enabled:hover:bg-sky-950/40"
          >
            {isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <ScanSearch aria-hidden="true" className="size-4" />
            )}
            {isPending ? "Checking readiness…" : "Check readiness"}
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={isPending || isPublishing || isDisabled}
            onClick={onPublish}
            className="h-11 shrink-0 rounded-xl px-4 enabled:bg-sky-900 enabled:text-white enabled:hover:bg-sky-800 dark:enabled:bg-sky-500 dark:enabled:text-sky-950 dark:enabled:hover:bg-sky-400"
          >
            {isPublishing ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Send aria-hidden="true" className="size-4" />
            )}
            {isPublishing ? "Publishing…" : "Publish assessment"}
          </Button>
        </div>
      </div>

      {visibleError ? (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p>{visibleError}</p>
        </div>
      ) : null}

      {visibleReport?.valid ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p>
            <span className="font-semibold">Ready to publish.</span> The saved
            questions passed the current structural checks.
          </p>
        </div>
      ) : null}

      {visibleReport && !visibleReport.valid ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <div className="flex items-start gap-3">
            <CircleAlert
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-semibold">Needs attention before publishing.</p>
              <p className="mt-1 text-sm leading-6">
                Correct the saved content below, then check readiness again.
              </p>
            </div>
          </div>
          <ul className="mt-3 list-disc space-y-1 pl-9 text-sm leading-6">
            {visibleReport.errors.map((issue, index) => (
              <li
                key={`${issue.code}-${issue.question_id ?? "assessment"}-${issue.choice_id ?? index}`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    {issueLabel(issue.code) ? (
                      <strong>{issueLabel(issue.code)}: </strong>
                    ) : null}
                    {issue.message}
                  </span>
                  {issue.question_id && onReviewQuestion ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onReviewQuestion(issue.question_id!)}
                    >
                      Review Question {issue.question_position ?? ""}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
