import { CircleCheck } from "lucide-react";
import type { ReactNode } from "react";

import { SkillLevelGuide } from "@/components/assessments/skill-level-guide";
import { StudentAnswerReview } from "@/components/assessments/student-answer-review";
import type { SkillLevel, SubmissionResult } from "@/lib/assessments/types";

const proficiency = {
  Proficient: { tone: "--success", badge: "bg-success-surface text-success" },
  Developing: { tone: "--warning", badge: "bg-warning-surface text-warning" },
  "Needs Improvement": { tone: "--destructive", badge: "bg-danger-surface text-destructive" },
} satisfies Record<SkillLevel, { tone: string; badge: string }>;

function SkillDistribution({ skills }: { skills: SubmissionResult["skill_breakdown"] }) {
  const counts: Record<SkillLevel, number> = { Proficient: 0, Developing: 0, "Needs Improvement": 0 };
  for (const skill of skills) counts[skill.level] += 1;

  let total = 0;
  const distribution = (Object.keys(counts) as SkillLevel[]).map((level) => {
    const count = counts[level];
    const start = total / skills.length * 100;
    total += count;
    return { level, count, start, end: total / skills.length * 100 };
  });
  const present = distribution.filter(({ count }) => count > 0);
  const segments = present.map(({ level, start, end }) =>
    `var(${proficiency[level].tone}) ${start}% ${end}%`,
  );

  return (
    <section aria-labelledby="skill-distribution-heading" className="op-surface min-w-0 p-4 sm:p-5 @min-[70rem]:px-6">
      <h2 id="skill-distribution-heading" className="text-lg font-semibold text-foreground">Skill distribution</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {skills.length} {skills.length === 1 ? "skill" : "skills"} by reported level
      </p>
      <div className="mt-4 flex min-w-0 items-center gap-3 sm:gap-5 @min-[70rem]:gap-6">
        <div aria-hidden="true" data-skill-pie className="aspect-square w-[100px] shrink-0 rounded-full border border-border sm:w-[120px] @min-[70rem]:w-36"
          style={{ background: segments.length === 1
            ? `var(${proficiency[present[0].level].tone})`
            : `conic-gradient(${segments.join(", ")})` }}
        />
        <dl className="min-w-0 flex-1 space-y-2.5 text-xs sm:text-sm">
          {distribution.map(({ level, count }) => (
            <div key={level} className="flex min-w-0 items-start justify-between gap-2">
              <dt className="flex min-w-0 items-baseline gap-2 [overflow-wrap:anywhere]">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: `var(${proficiency[level].tone})` }} />
                {level}
              </dt>
              <dd className="shrink-0 font-semibold tabular-nums">{count} / {skills.length}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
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
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <p className="flex items-center gap-2 font-semibold text-primary">
          <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
          Submitted
        </p>
        <time dateTime={result.submitted_at} className="text-muted-foreground">
          {formatSubmittedAt(result.submitted_at)}
        </time>
      </div>

      <div className={`grid min-w-0 gap-4 ${result.skill_breakdown.length ? "@min-[42rem]:grid-cols-2" : ""}`}>
        <section aria-label="Overall score" className="op-surface min-w-0 p-4 sm:p-5 @min-[70rem]:px-6">
          <h2 className="text-lg font-semibold text-foreground">Overall score</h2>
          <p className="mt-1 text-sm text-muted-foreground">Points earned in this assessment</p>
          <div className="mt-4 flex min-w-0 items-center gap-3 sm:gap-5 @min-[70rem]:gap-6">
            <div data-score-donut className="relative grid aspect-square w-[100px] shrink-0 place-items-center rounded-full sm:w-[120px] @min-[70rem]:w-36"
              style={{ background: `conic-gradient(var(--primary) 0 ${result.percentage}%, var(--raised) ${result.percentage}% 100%)` }}
            >
              <div aria-hidden="true" className="absolute inset-[12%] rounded-full bg-card" />
              <div className="relative text-center leading-tight">
                <span className="block text-xl font-semibold tabular-nums tracking-tight sm:text-2xl @min-[70rem]:text-3xl">{result.percentage}%</span>
                <span className="text-xs text-muted-foreground">Earned</span>
              </div>
            </div>
            <dl className="min-w-0">
              <div className="flex flex-col-reverse gap-1">
                <dt className="text-sm text-muted-foreground">Points earned</dt>
                <dd className="text-xl font-semibold tabular-nums tracking-tight [overflow-wrap:anywhere] sm:text-2xl @min-[70rem]:text-3xl">
                  {result.earned_points} / {result.total_points}
                </dd>
              </div>
            </dl>
          </div>
        </section>
        {result.skill_breakdown.length ? <SkillDistribution skills={result.skill_breakdown} /> : null}
      </div>

      <div className="flex min-w-0 flex-col gap-4 empty:hidden @min-[62rem]:flex-row @min-[62rem]:items-start @min-[62rem]:[&>:first-child]:flex-[1.55_1_0%] @min-[62rem]:[&>:last-child]:flex-1">
        {result.skill_breakdown.length > 0 ? (
          <section aria-labelledby="skill-breakdown-heading" className="op-surface @container min-w-0 p-4 sm:p-5">
            <h2 id="skill-breakdown-heading" className="text-lg font-semibold text-foreground">Individual skill performance</h2>
            <p className="mt-1 text-sm text-muted-foreground">Exact scores and proficiency levels for each skill.</p>
            <table role="table" aria-labelledby="skill-breakdown-heading" className="mt-3 block w-full table-fixed text-sm @min-[33rem]:table">
              <colgroup className="hidden @min-[33rem]:table-column-group">
                <col className="w-[44%]" /><col className="w-[15%]" /><col className="w-[15%]" /><col className="w-[26%]" />
              </colgroup>
              <thead role="rowgroup" className="sr-only @min-[33rem]:not-sr-only @min-[33rem]:table-header-group">
                <tr role="row" className="text-left text-xs text-muted-foreground [&>th]:px-1.5 [&>th]:py-2 [&>th]:font-medium [&>th]:[overflow-wrap:anywhere]">
                  <th scope="col" className="!pl-0">Skill</th>
                  <th scope="col">Points earned</th>
                  <th scope="col">Percentage</th>
                  <th scope="col">Level</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="block @min-[33rem]:table-row-group">
                {result.skill_breakdown.map((entry) => (
                  <tr key={entry.skill_id} role="row"
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-t border-border py-2 @min-[33rem]:table-row @min-[33rem]:[&>*]:px-1.5 @min-[33rem]:[&>*]:py-2.5">
                    <th scope="row" role="rowheader" className="col-span-2 min-w-0 text-left font-semibold text-foreground [overflow-wrap:anywhere] @min-[33rem]:!pl-0">
                      {entry.skill_name}
                    </th>
                    <td role="cell" className="col-start-1 row-start-2 tabular-nums [overflow-wrap:anywhere]">
                      <span className="text-xs text-muted-foreground @min-[33rem]:hidden">Points </span>
                      {entry.earned} / {entry.possible}
                    </td>
                    <td role="cell" className="col-start-1 row-start-3 font-semibold tabular-nums">
                      {entry.percentage}%
                    </td>
                    <td role="cell" className="col-start-2 row-span-2 row-start-2 text-right @min-[33rem]:text-left @min-[33rem]:!pr-0">
                      <span className={`inline-block max-w-32 rounded-md border border-current/25 px-1.5 py-0.5 text-xs font-semibold [overflow-wrap:anywhere] ${proficiency[entry.level].badge}`}>
                        {entry.level}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <details className="mt-3 border-t border-border pt-1">
              <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring">
                How skill levels are assigned
              </summary>
              <SkillLevelGuide />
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
