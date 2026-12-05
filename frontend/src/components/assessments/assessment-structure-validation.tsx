"use client";

import {
  CircleAlert,
  CircleCheck,
  ClipboardCheck,
  LoaderCircle,
  ScanSearch,
  Send,
} from "lucide-react";
import type { ReactNode } from "react";

import { questionTypeLabel } from "@/components/assessments/assessment-question-navigator";
import { Button } from "@/components/ui/button";
import type { AssessmentValidationError, AssessmentValidationReport, QuestionRecord } from "@/lib/assessments/types";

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
  questions?: QuestionRecord[];
  feedback?: ReactNode;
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
  questions,
  feedback,
}: AssessmentStructureValidationProps) {
  // A rejected publish returns the same report shape, so the newer publish
  // result simply supersedes any earlier structure-check result.
  const visibleReport = publishReport ?? report;
  const visibleError = publishError ?? error;
  const questionIssues = new Map<number, { position?: number; type?: string; issues: AssessmentValidationError[] }>();
  const draftIssues: AssessmentValidationError[] = [];
  const savedQuestions = new Map(questions?.map((question) => [question.id, question]));
  for (const issue of visibleReport?.errors ?? []) {
    const id = issue.question_id;
    const question = id === undefined ? undefined : savedQuestions.get(id);
    if (id === undefined || (questions && !question)) {
      draftIssues.push(issue);
      continue;
    }
    const group = questionIssues.get(id) ?? {
      position: question?.position ?? issue.question_position,
      type: question ? questionTypeLabel[question.question_type] : undefined,
      issues: [],
    };
    group.issues.push(issue);
    questionIssues.set(id, group);
  }

  function renderIssues(issues: AssessmentValidationError[]) {
    return (
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 [overflow-wrap:anywhere]">
        {issues.map((issue, index) => {
          const label = issueLabel(issue.code);
          return <li key={`${issue.code}-${issue.choice_id ?? "issue"}-${index}`}>
            {label ? <strong>{label}. </strong> : null}{issue.message}
          </li>;
        })}
      </ul>
    );
  }

  return (
    <section aria-labelledby="assessment-publish-heading"
      className="op-surface min-w-0 scroll-mt-24 p-4 sm:p-5">
      <h3 id="assessment-publish-heading" className="text-base font-semibold">Publish readiness</h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        Check the saved draft for issues. Publishing runs its own validation on the server.
      </p>

      {feedback}
      {isPending || isPublishing ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {isPublishing ? "Publishing the saved assessment…" : "Checking the saved draft…"}
        </p>
      ) : !isDisabled && !feedback && !visibleReport && !visibleError ? (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-muted/55 px-3 py-2 text-sm text-muted-foreground">
          <ClipboardCheck aria-hidden="true" className="size-4 shrink-0" />
          Readiness not checked.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2 max-sm:[&>button]:w-full">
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

      {visibleReport?.valid && !visibleError && !isPublishing ? (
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
        <section aria-labelledby="assessment-readiness-issues" className="mt-4">
          <div role="status" className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950 dark:bg-amber-950/35 dark:text-amber-100">
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            <h4 id="assessment-readiness-issues">Needs attention before publishing.</h4>
          </div>
          <div className="divide-y divide-border">
            {draftIssues.length ? (
              <div className="py-3">
                <h5 className="text-sm font-semibold">Draft issues</h5>
                {renderIssues(draftIssues)}
              </div>
            ) : null}
            {[...questionIssues].sort(([, a], [, b]) => (a.position ?? Infinity) - (b.position ?? Infinity)).map(([id, group]) => (
              <div className="min-w-0 py-3" key={id}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h5 className="text-sm font-semibold">
                    Question{group.position ? ` ${group.position}` : ""}{group.type ? ` · ${group.type}` : ""}
                  </h5>
                  {onReviewQuestion ? (
                    <Button type="button" variant="outline" size="sm" className="min-h-11"
                      onClick={() => onReviewQuestion(id)}>
                      Review Question{group.position ? ` ${group.position}` : ""}
                    </Button>
                  ) : null}
                </div>
                {renderIssues(group.issues)}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </section>
  );
}
