import type { ReactNode } from "react";
import { SkillLevelGuide } from "@/components/assessments/skill-level-guide";
import type { SubmissionStatus, TeacherResultDetail } from "@/lib/assessments/types";

const STATUS_LABELS: Record<SubmissionStatus, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  SUBMITTED: "Submitted",
  SCORED: "Scored",
  RESULT_PUBLISHED: "Result published",
};

const DISCLOSURE_CLASS =
  "w-fit max-w-full cursor-pointer rounded-md py-2 text-sm font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function formatSubmittedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function validPercentage(percentage: number | null): percentage is number {
  return percentage !== null && Number.isInteger(percentage) && percentage >= 0 && percentage <= 100;
}

export function TeacherResultDetailView({
  result,
  beforeEvidence,
}: {
  result: TeacherResultDetail;
  beforeEvidence?: ReactNode;
}) {
  const fullName = [result.student_first_name.trim(), result.student_last_name.trim()]
    .filter(Boolean)
    .join(" ");
  const finalized = !result.grading_pending &&
    (result.status === "SCORED" || result.status === "RESULT_PUBLISHED");
  const hasScore = finalized && Number.isFinite(result.earned_points) &&
    Number.isFinite(result.total_points) && result.total_points > 0 &&
    result.earned_points >= 0 && result.earned_points <= result.total_points;
  const pendingCount = result.pending_answers.length;

  return (
    <>
      <section aria-labelledby="teacher-result-student" className="min-w-0 rounded-xl border border-border bg-card">
        <div className="grid min-w-0 gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start md:px-5">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <h2 id="teacher-result-student" className="text-xl font-semibold tracking-tight text-foreground">
              {fullName || result.student_username}
            </h2>
            {fullName && fullName !== result.student_username ? (
              <p className="text-sm text-muted-foreground">{result.student_username}</p>
            ) : null}
            <p className="mt-1 text-sm font-medium text-foreground">{result.assessment_title}</p>
          </div>
          <div className="min-w-0 border-t border-border pt-3 sm:max-w-80 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
            {result.grading_pending ? (
              <>
                <p className="text-sm font-semibold text-primary">Awaiting teacher review</p>
                {pendingCount > 0 ? (
                  <p className="mt-1 text-sm font-medium text-foreground">
                    {pendingCount} {pendingCount === 1 ? "answer" : "answers"} awaiting review
                  </p>
                ) : null}
                <p className="mt-1 text-sm text-muted-foreground">
                  Final performance is available after pending answers are resolved.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-primary">{STATUS_LABELS[result.status]}</p>
                {hasScore ? (
                  <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">Score</dt>
                      <dd className="text-lg font-semibold tabular-nums [overflow-wrap:anywhere]">
                        {result.earned_points} / {result.total_points}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Percentage</dt>
                      <dd className="text-lg font-semibold tabular-nums">
                        {validPercentage(result.percentage) ? `${result.percentage}%` : "Unavailable"}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">Finalized score and percentage unavailable.</p>
                )}
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border px-4 py-2.5 text-xs text-muted-foreground md:px-5">
          <span className="font-medium text-foreground">Attempt {result.attempt_number}</span>
          <span>Submission #{result.id}</span>
          <span>Submitted <time dateTime={result.submitted_at}>{formatSubmittedAt(result.submitted_at)}</time></span>
          {result.is_official ? (
            <span className="rounded-full border border-primary/25 bg-primary/5 px-2 py-0.5 font-medium text-primary">
              Official result
            </span>
          ) : null}
        </div>
      </section>

      {beforeEvidence}

      {finalized ? (
        <section aria-labelledby="teacher-skill-breakdown-heading" className="min-w-0 rounded-xl border border-border bg-card">
          <div className="px-4 py-3 md:px-5">
            <h2 id="teacher-skill-breakdown-heading" className="text-base font-semibold text-foreground">
              Skill breakdown
            </h2>
          </div>
          {result.skill_breakdown.length > 0 ? (
            <>
              <ul className="divide-y divide-border border-t border-border">
                {result.skill_breakdown.map((entry) => (
                  <li key={entry.skill_id} className="min-w-0 px-4 py-2.5 md:px-5">
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                      <div className="min-w-0 grow">
                        <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{entry.skill_name}</h3>
                        <p className="text-xs text-muted-foreground">{entry.level}</p>
                      </div>
                      <p className="text-sm text-muted-foreground tabular-nums">
                        {entry.earned} of {entry.possible} points ({validPercentage(entry.percentage)
                          ? `${entry.percentage}%` : "percentage unavailable"})
                      </p>
                    </div>
                    {validPercentage(entry.percentage) ? (
                      <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${entry.percentage}%` }} />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              <details className="min-w-0 border-t border-border px-4 py-1 md:px-5">
                <summary className={DISCLOSURE_CLASS}>How skill levels are assigned</summary>
                <SkillLevelGuide />
              </details>
            </>
          ) : (
            <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground md:px-5">
              No skill evidence is available for this result.
            </p>
          )}
        </section>
      ) : null}

      {result.graded_essays.length > 0 ? (
        <section aria-labelledby="teacher-graded-essays-heading" className="min-w-0 rounded-xl border border-border bg-card px-4 py-3 md:px-5">
          <h2 id="teacher-graded-essays-heading" className="text-base font-semibold text-foreground">
            Reviewed essay grading
          </h2>
          <details>
            <summary className={DISCLOSURE_CLASS}>
              View {result.graded_essays.length} reviewed {result.graded_essays.length === 1 ? "essay" : "essays"}
            </summary>
            <div className="divide-y divide-border border-t border-border [overflow-wrap:anywhere]">
              {result.graded_essays.map((essay) => (
                <article key={essay.id} className="space-y-3 py-3 text-sm">
                  <div>
                    <h3 className="whitespace-pre-wrap font-semibold text-foreground">{essay.question_prompt}</h3>
                    <p className="mt-1 font-medium text-muted-foreground">
                      Score {essay.points_awarded} / {essay.question_points}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground">Student response</h4>
                    <p className="mt-1 whitespace-pre-wrap rounded-md bg-muted/60 p-3">{essay.text_response}</p>
                  </div>
                  <div>
                    <h4 className="font-semibold text-foreground">Rubric scores</h4>
                    <dl className="mt-1 divide-y divide-border rounded-md border border-border">
                      {essay.rubric_scores.map((criterion) => (
                        <div key={criterion.criterion_id} data-criterion-id={criterion.criterion_id} className="grid gap-x-4 gap-y-1 p-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
                          <dt className="min-w-0 font-medium">{criterion.title}</dt>
                          <dd className="font-semibold tabular-nums">{criterion.points_awarded} / {criterion.max_points}</dd>
                          <dd className="min-w-0 whitespace-pre-wrap text-muted-foreground sm:col-span-2">
                            {criterion.description}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  {essay.teacher_feedback.trim() ? (
                    <div>
                      <h4 className="font-semibold text-foreground">Teacher feedback</h4>
                      <p className="mt-1 whitespace-pre-wrap">{essay.teacher_feedback}</p>
                    </div>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    Reviewed <time dateTime={essay.reviewed_at}>{formatSubmittedAt(essay.reviewed_at)}</time>
                    {" · Finalized, read-only"}
                  </p>
                </article>
              ))}
            </div>
          </details>
        </section>
      ) : null}
    </>
  );
}
