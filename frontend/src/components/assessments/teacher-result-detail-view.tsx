import { Award } from "lucide-react";

import { SkillLevelGuide } from "@/components/assessments/skill-level-guide";
import { Card, CardContent } from "@/components/ui/card";
import type { SkillLevel, TeacherResultDetail } from "@/lib/assessments/types";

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

function studentDisplayName(result: TeacherResultDetail): string {
  const fullName = [result.student_first_name.trim(), result.student_last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName || result.student_username;
}

/**
 * Teacher/admin's read-only view of one student's submitted result.
 *
 * A small, separate presentation component rather than a reuse of
 * `StudentAssessmentResult`: that component's wording and its "back to
 * assigned assessments" link are student-specific, and this view also needs
 * a student-identity heading that component has no reason to carry.
 */
export function TeacherResultDetailView({
  result,
}: {
  result: TeacherResultDetail;
}) {
  return (
    <div>
      <div className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {result.assessment_title}
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
          {studentDisplayName(result)}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {result.student_username} &middot; Submitted{" "}
          {formatSubmittedAt(result.submitted_at)}
        </p>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-muted-foreground">
          <span>Attempt {result.attempt_number}</span>
          {result.is_official ? (
            <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              Official result
            </span>
          ) : null}
        </p>

        {result.grading_pending ? (
          <div className="mt-6 border-t border-border pt-6">
            <p className="text-xs font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-300">
              Awaiting teacher review
            </p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              This submission does not have a final score yet. Complete the
              pending answer review below to finalize it.
            </p>
          </div>
        ) : (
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
        )}
      </div>

      {result.graded_essays.length > 0 ? (
        <section aria-labelledby="teacher-graded-essays-heading" className="mt-6">
          <h2 id="teacher-graded-essays-heading" className="text-lg font-semibold text-foreground">
            Reviewed essay grading
          </h2>
          <div className="mt-4 space-y-4">
            {result.graded_essays.map((essay) => (
              <article key={essay.id} className="rounded-2xl border border-border bg-card p-5 sm:p-6">
                <h3 className="font-semibold text-foreground">{essay.question_prompt}</h3>
                <p className="mt-1 text-sm font-medium text-muted-foreground">
                  Score {essay.points_awarded} / {essay.question_points}
                </p>
                <h4 className="mt-4 text-sm font-semibold text-foreground">Student response</h4>
                <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-muted/60 p-3 text-sm text-foreground">
                  {essay.text_response}
                </p>
                <h4 className="mt-4 text-sm font-semibold text-foreground">Rubric scores</h4>
                <dl className="mt-2 divide-y divide-border rounded-lg border border-border">
                  {essay.rubric_scores.map((criterion) => (
                    <div key={criterion.criterion_id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                      <div className="min-w-0 flex-1">
                        <dt className="text-sm font-medium text-foreground">{criterion.title}</dt>
                        <dd className="mt-1 text-sm text-muted-foreground">{criterion.description}</dd>
                      </div>
                      <dd className="shrink-0 text-sm font-semibold text-foreground">
                        {criterion.points_awarded} / {criterion.max_points}
                      </dd>
                    </div>
                  ))}
                </dl>
                {essay.teacher_feedback.trim() ? (
                  <div className="mt-4">
                    <h4 className="text-sm font-semibold text-foreground">Teacher feedback</h4>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
                      {essay.teacher_feedback}
                    </p>
                  </div>
                ) : null}
                <p className="mt-4 text-xs text-muted-foreground">
                  Reviewed {formatSubmittedAt(essay.reviewed_at)} · Finalized, read-only
                </p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {!result.grading_pending && result.skill_breakdown.length > 0 ? (
        <section aria-labelledby="teacher-skill-breakdown-heading" className="mt-6">
          <h2
            id="teacher-skill-breakdown-heading"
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
          <details className="mt-4 min-w-0">
            <summary className="w-fit max-w-full cursor-pointer rounded-lg px-2 py-2 text-sm font-medium text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-300">
              How skill levels are assigned
            </summary>
            <SkillLevelGuide />
          </details>
        </section>
      ) : null}
    </div>
  );
}
