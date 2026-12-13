import type { ReactNode } from "react";

import { SkillLevelGuide } from "@/components/assessments/skill-level-guide";
import type { SkillBreakdownEntry, SkillLevel } from "@/lib/assessments/types";

const proficiency = {
  Proficient: { tone: "--success", badge: "bg-success-surface text-success" },
  Developing: { tone: "--warning", badge: "bg-warning-surface text-warning" },
  "Needs Improvement": { tone: "--destructive", badge: "bg-danger-surface text-destructive" },
} satisfies Record<SkillLevel, { tone: string; badge: string }>;

function OverallScore({ earned, total, percentage }: { earned: number; total: number; percentage: number }) {
  const hasPercentage = Number.isFinite(percentage);
  const showDonut = hasPercentage && percentage >= 0 && percentage <= 100
    && Number.isFinite(total) && total > 0 && Number.isFinite(earned) && earned >= 0 && earned <= total;

  return (
    <section aria-labelledby="parent-overall-score" className="op-surface min-w-0 p-4 sm:p-5">
      <h2 id="parent-overall-score" className="text-lg font-semibold text-foreground">Overall score</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {showDonut ? "Reported share of possible points earned in this assessment." : "Score chart unavailable for this result."}
      </p>
      <div className="mt-4 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-5">
        <div className={showDonut ? "relative grid aspect-square w-[100px] shrink-0 place-items-center rounded-full sm:w-[120px] @min-[70rem]:w-36 print:aspect-auto print:w-auto" : undefined}>
          {showDonut ? (
            <div
              aria-hidden="true"
              data-parent-score-donut
              className="absolute inset-0 rounded-full print:hidden"
              style={{ background: `conic-gradient(var(--primary) 0% ${percentage}%, var(--raised) ${percentage}% 100%)` }}
            >
              <span className="absolute inset-[12%] rounded-full bg-card" />
            </div>
          ) : null}
          <p className="relative text-xl font-semibold tabular-nums text-foreground sm:text-2xl">
            <span className="sr-only">Authoritative percentage: </span>
            {hasPercentage ? `${percentage}%` : "Percentage unavailable"}
          </p>
        </div>
        <dl className="min-w-0">
          <dt className="text-sm text-muted-foreground">Points earned out of possible</dt>
          <dd className="text-xl font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{earned} / {total}</dd>
        </dl>
      </div>
    </section>
  );
}

function SkillDistribution({ skills }: { skills: SkillBreakdownEntry[] }) {
  const counts: Record<SkillLevel, number> = { Proficient: 0, Developing: 0, "Needs Improvement": 0 };
  for (const skill of skills) counts[skill.level] += 1;
  let cumulative = 0;
  const segments = (Object.keys(counts) as SkillLevel[]).flatMap((level) => {
    const count = counts[level];
    if (!count) return [];
    const from = cumulative / skills.length * 100;
    cumulative += count;
    return [`var(${proficiency[level].tone}) ${from}% ${cumulative / skills.length * 100}%`];
  });
  const singleLevel = (Object.keys(counts) as SkillLevel[]).find((level) => counts[level] === skills.length);

  return (
    <section aria-labelledby="parent-skill-distribution" className="op-surface min-w-0 p-4 sm:p-5">
      <h2 id="parent-skill-distribution" className="text-lg font-semibold text-foreground">Skill distribution</h2>
      <p className="mt-1 text-sm text-muted-foreground">{skills.length} {skills.length === 1 ? "skill" : "skills"} by reported proficiency in this assessment</p>
      <div className="mt-4 flex min-w-0 items-center gap-3 sm:gap-5">
        <div
          aria-hidden="true"
          data-parent-skill-pie
          className="aspect-square w-[100px] shrink-0 rounded-full border border-border sm:w-[120px] @min-[70rem]:w-36 print:hidden"
          style={{ background: singleLevel ? `var(${proficiency[singleLevel].tone})` : `conic-gradient(${segments.join(", ")})` }}
        />
        <dl className="min-w-0 flex-1 space-y-2 text-sm">
          {(Object.keys(counts) as SkillLevel[]).map((level) => (
            <div key={level} className="flex items-start justify-between gap-2">
              <dt className="flex min-w-0 items-baseline gap-2 [overflow-wrap:anywhere]">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm print:hidden" style={{ backgroundColor: `var(${proficiency[level].tone})` }} />
                {level}
              </dt>
              <dd className="font-semibold tabular-nums">{counts[level]}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function SkillPerformance({ skills }: { skills: SkillBreakdownEntry[] }) {
  return (
    <section aria-labelledby="parent-skill-performance" className="op-surface @container min-w-0 p-4 sm:p-5">
      <h2 id="parent-skill-performance" className="text-lg font-semibold text-foreground">Individual skill performance</h2>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        Performance in this assessment only; this does not represent lifetime mastery or progress over time.
      </p>
      <table
        data-parent-skill-table
        role="table"
        aria-labelledby="parent-skill-performance"
        className="mt-3 block w-full table-fixed text-sm @min-[33rem]:table"
      >
        <thead role="rowgroup" className="sr-only @min-[33rem]:not-sr-only @min-[33rem]:table-header-group">
          <tr role="row" className="text-left text-xs text-muted-foreground [&>th]:px-1.5 [&>th]:py-2 [&>th]:font-medium">
            <th scope="col" className="w-[42%]">Skill</th>
            <th scope="col" className="w-[15%]">Points</th>
            <th scope="col" className="w-[15%]">Score</th>
            <th scope="col" className="w-[28%]">Level</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="block @min-[33rem]:table-row-group">
          {skills.map((entry) => (
            <tr key={entry.skill_id} role="row" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-t border-border py-2 @min-[33rem]:table-row @min-[33rem]:[&>*]:px-1.5 @min-[33rem]:[&>*]:py-2">
              <th scope="row" role="rowheader" className="col-span-2 min-w-0 text-left font-semibold text-foreground [overflow-wrap:anywhere]">
                {entry.skill_name}
              </th>
              <td role="cell" className="col-start-1 row-start-2 tabular-nums [overflow-wrap:anywhere]">
                <span className="text-xs text-muted-foreground @min-[33rem]:hidden print:hidden">Points </span>
                {entry.earned} / {entry.possible}
              </td>
              <td role="cell" className="col-start-1 row-start-3 font-semibold tabular-nums">{entry.percentage}%</td>
              <td role="cell" className="col-start-2 row-span-2 row-start-2 min-w-0 text-right @min-[33rem]:text-left">
                <span className={`inline-block max-w-32 rounded-md border border-current/25 px-1.5 py-0.5 text-xs font-semibold [overflow-wrap:anywhere] ${proficiency[entry.level].badge}`}>
                  {entry.level}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="mt-3 border-t border-border pt-1 print:hidden">
        <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring">
          How skill levels are assigned
        </summary>
        <SkillLevelGuide />
      </details>
      <div data-parent-print-guide><SkillLevelGuide /></div>
    </section>
  );
}

export function ParentReportResults({
  earned, total, percentage, skills, recommendation,
}: {
  earned: number;
  total: number;
  percentage: number;
  skills: SkillBreakdownEntry[];
  recommendation: ReactNode;
}) {
  const hasSkills = skills.length > 0;

  return (
    <div className="@container mt-4 space-y-4">
      <div className={`grid min-w-0 gap-4 print:block print:space-y-3 ${hasSkills ? "@min-[42rem]:grid-cols-2" : ""}`}>
        <OverallScore earned={earned} total={total} percentage={percentage} />
        {hasSkills ? <SkillDistribution skills={skills} /> : null}
      </div>
      {hasSkills || recommendation ? (
        <div className={`grid min-w-0 items-start gap-4 print:block print:space-y-3 ${hasSkills && recommendation ? "@min-[62rem]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]" : ""}`}>
          {hasSkills ? <SkillPerformance skills={skills} /> : null}
          {recommendation}
        </div>
      ) : null}
    </div>
  );
}
