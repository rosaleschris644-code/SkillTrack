import { Award, CircleCheck } from "lucide-react";
import Link from "next/link";

import { SkillLevelGuide } from "@/components/assessments/skill-level-guide";
import { StudentAnswerReview } from "@/components/assessments/student-answer-review";
import { Card, CardContent } from "@/components/ui/card";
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
}: {
  result: SubmissionResult;
}) {
  return (
    <div>
      <div className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none">
        <div className="flex items-center gap-3 text-emerald-800 dark:text-emerald-300">
          <CircleCheck aria-hidden="true" className="size-6 shrink-0" />
          <p className="font-semibold">Submitted</p>
        </div>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-foreground">
          {result.assessment_title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Submitted {formatSubmittedAt(result.submitted_at)}
        </p>

        <dl className="mt-6 grid gap-4 border-t border-border pt-6 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Score
            </dt>
            <dd className="mt-1 text-2xl font-semibold text-foreground">
              {result.earned_points} / {result.total_points}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Percentage
            </dt>
            <dd className="mt-1 text-2xl font-semibold text-foreground">
              {result.percentage}%
            </dd>
          </div>
        </dl>
      </div>

      {result.graded_essays.length > 0 ? (
        <section aria-labelledby="essay-grading-heading" className="mt-6">
          <h2
            id="essay-grading-heading"
            className="text-lg font-semibold text-foreground"
          >
            Essay grading
          </h2>
          <div className="mt-4 space-y-4">
            {result.graded_essays.map((essay) => (
              <article
                key={essay.id}
                className="rounded-2xl border border-sky-100 bg-card p-5 sm:p-6 dark:border-sky-900/40"
              >
                <h3 className="font-semibold text-foreground">
                  {essay.question_prompt}
                </h3>
                <p className="mt-1 text-sm font-medium text-muted-foreground">
                  Score {essay.points_awarded} / {essay.question_points}
                </p>
                <h4 className="mt-4 text-sm font-semibold text-foreground">
                  Rubric scores
                </h4>
                <dl className="mt-2 divide-y divide-border rounded-lg border border-border">
                  {essay.rubric_scores.map((criterion) => (
                    <div
                      key={criterion.criterion_id}
                      className="flex flex-wrap items-start justify-between gap-3 p-3"
                    >
                      <dt className="min-w-0 flex-1 text-sm font-medium text-foreground">
                        {criterion.title}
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
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
                    {essay.teacher_feedback.trim() ||
                      "No written feedback was provided."}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {result.skill_breakdown.length > 0 ? (
        <section aria-labelledby="skill-breakdown-heading" className="mt-6">
          <h2
            id="skill-breakdown-heading"
            className="flex items-center gap-2 text-lg font-semibold text-foreground"
          >
            <Award aria-hidden="true" className="size-5 text-sky-800 dark:text-sky-300" />
            Skill breakdown
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {result.skill_breakdown.map((entry) => (
              <Card
                key={entry.skill_id}
                className="gap-0 rounded-2xl border border-sky-100 bg-card py-0 dark:border-sky-900/40"
              >
                <CardContent className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="min-w-0 flex-1 break-words font-semibold text-foreground [overflow-wrap:anywhere]">
                      {entry.skill_name}
                    </h3>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${levelStyles(
                        entry.level,
                      )}`}
                    >
                      {entry.level}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">
                    {entry.earned} of {entry.possible} points (
                    {entry.percentage}%)
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
          <SkillLevelGuide />
        </section>
      ) : null}

      <StudentAnswerReview assignmentId={result.assignment_id} submissionId={result.id} />
      <Link
        href="/workspace/assigned"
        className="mt-8 inline-flex min-h-11 items-center justify-center rounded-xl border border-sky-200 bg-white px-4 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
      >
        Back to assigned assessments
      </Link>
    </div>
  );
}
