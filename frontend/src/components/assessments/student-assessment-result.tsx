import { Award, CircleCheck } from "lucide-react";
import type { ReactNode } from "react";

import { SkillLevelGuide } from "@/components/assessments/skill-level-guide";
import { StudentAnswerReview } from "@/components/assessments/student-answer-review";
import type { SkillLevel, SubmissionResult } from "@/lib/assessments/types";

function levelStyles(level: SkillLevel): string {
  if (level === "Proficient") {
    return "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200";
  }
  if (level === "Developing") {
    return "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200";
  }
  return "border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200";
}

function formatSubmittedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function StudentAssessmentResult({
  result,
  recommendation,
}: {
  result: SubmissionResult;
  recommendation?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <section aria-label="Score summary" className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-primary" />
            Submitted
          </p>
          <time dateTime={result.submitted_at} className="text-sm text-muted-foreground">
            {formatSubmittedAt(result.submitted_at)}
          </time>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-4 border-t border-border pt-3">
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Score</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
              {result.earned_points} / {result.total_points}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Percentage</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{result.percentage}%</dd>
          </div>
        </dl>
      </section>

      <div className="flex min-w-0 flex-col items-stretch gap-4 empty:hidden min-[1200px]:flex-row min-[1200px]:items-start min-[1200px]:[&>*]:flex-1">
        {result.skill_breakdown.length > 0 ? (
          <section aria-labelledby="skill-breakdown-heading" className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 id="skill-breakdown-heading" className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <Award aria-hidden="true" className="size-5 shrink-0 text-primary" />
              Skill breakdown
            </h2>
            <ul className="mt-2 divide-y divide-border">
              {result.skill_breakdown.map((entry) => (
                <li key={entry.skill_id} className="min-w-0 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 flex-1 font-semibold text-foreground [overflow-wrap:anywhere]">{entry.skill_name}</h3>
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${levelStyles(entry.level)}`}>{entry.level}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {entry.earned} of {entry.possible} points ({entry.percentage}%)
                  </p>
                  <div role="meter" aria-label={entry.skill_name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={entry.percentage}
                    className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${entry.percentage}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            <details className="mt-1 rounded-lg border border-border bg-muted/20">
              <summary className="min-h-11 cursor-pointer rounded-lg px-3 py-3 text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                How skill levels are assigned
              </summary>
              <div className="px-3 pb-3"><SkillLevelGuide /></div>
            </details>
          </section>
        ) : null}
        {recommendation}
      </div>

      {result.graded_essays.length > 0 ? (
        <section aria-labelledby="essay-grading-heading" className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2
            id="essay-grading-heading"
            className="text-lg font-semibold text-foreground"
          >
            Essay grading
          </h2>
          <div className="mt-3 divide-y divide-border">
            {result.graded_essays.map((essay) => (
              <article
                key={essay.id}
                className="min-w-0 py-3 first:pt-0 last:pb-0"
              >
                <h3 className="font-semibold whitespace-pre-wrap [overflow-wrap:anywhere] text-foreground">
                  {essay.question_prompt}
                </h3>
                <p className="mt-1 text-sm font-medium text-muted-foreground">
                  Score {essay.points_awarded} / {essay.question_points}
                </p>
                <h4 className="mt-4 text-sm font-semibold text-foreground">
                  Rubric scores
                </h4>
                <dl className="mt-2 divide-y divide-border rounded-lg border border-border bg-muted/20">
                  {essay.rubric_scores.map((criterion) => (
                    <div
                      key={criterion.criterion_id}
                      className="flex flex-wrap items-start justify-between gap-3 p-3"
                    >
                      <dt className="min-w-0 flex-1 text-sm font-medium whitespace-pre-wrap [overflow-wrap:anywhere] text-foreground">
                        {criterion.title}
                        {criterion.description ? (
                          <span className="mt-1 block font-normal text-muted-foreground">{criterion.description}</span>
                        ) : null}
                      </dt>
                      <dd className="shrink-0 text-sm font-semibold text-foreground">
                        {criterion.points_awarded} / {criterion.max_points}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-4">
                  <h4 className="text-sm font-semibold text-foreground">
                    Teacher feedback
                  </h4>
                  <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm text-foreground">
                    {essay.teacher_feedback.trim() ||
                      "No written feedback was provided."}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <StudentAnswerReview assignmentId={result.assignment_id} submissionId={result.id} />
    </div>
  );
}
