import { SKILL_LEVELS, type SkillBreakdownEntry } from "@/lib/assessments/types";

const tones = {
  Proficient: "var(--success)",
  Developing: "var(--warning)",
  "Needs Improvement": "var(--destructive)",
};

export function SkillProficiencyDonut({
  skills,
  emptyMessage,
}: {
  skills: readonly SkillBreakdownEntry[];
  emptyMessage: string;
}) {
  if (skills.length === 0) {
    return <p className="mt-3 text-sm leading-5 text-muted-foreground">{emptyMessage}</p>;
  }

  const counts = { Proficient: 0, Developing: 0, "Needs Improvement": 0 };
  for (const skill of skills) counts[skill.level]++;

  let offset = 0;
  const segments = SKILL_LEVELS.flatMap((level) => {
    if (!counts[level]) return [];
    const start = offset / skills.length * 100;
    offset += counts[level];
    return [`${tones[level]} ${start}% ${offset / skills.length * 100}%`];
  });
  const fullRing = SKILL_LEVELS.find((level) => counts[level] === skills.length);

  return (
    <div data-skill-proficiency className="@container mt-4 min-w-0">
      <div className="grid min-w-0 items-center gap-3 @min-[17rem]:grid-cols-[auto_minmax(0,1fr)] @min-[22rem]:gap-5">
        <div className="relative isolate grid size-24 place-items-center justify-self-center @min-[22rem]:size-28">
          <div
            data-skill-ring
            aria-hidden="true"
            className="absolute inset-0 -z-10 rounded-full"
            style={{ background: fullRing ? tones[fullRing] : `conic-gradient(${segments.join(", ")})` }}
          >
            <div className="absolute inset-[12%] rounded-full bg-card" />
          </div>
          <p className="text-center leading-tight">
            <span className="block text-2xl font-semibold tabular-nums text-foreground">{skills.length}</span>
            <span className="block text-xs text-muted-foreground">{skills.length === 1 ? "scored skill" : "scored skills"}</span>
          </p>
        </div>
        <dl aria-label="Skill proficiency counts" className="min-w-0 space-y-2 text-sm">
          {SKILL_LEVELS.map((level) => (
            <div key={level} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2">
              <dt className="flex items-baseline gap-2 [overflow-wrap:anywhere]">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: tones[level] }} />
                {level}
              </dt>
              <dd className="font-semibold tabular-nums">{counts[level]}</dd>
            </div>
          ))}
        </dl>
      </div>
      <details className="mt-3 border-t border-border">
        <summary className="min-h-11 cursor-pointer rounded-lg px-2 py-3 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring">
          View individual skills ({skills.length})
        </summary>
        <ul aria-label="Individual skills" className="divide-y divide-border">
          {skills.map((skill) => (
            <li key={skill.skill_id} className="grid min-w-0 gap-1 py-2 @min-[25rem]:grid-cols-[minmax(0,1fr)_auto]">
              <span className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">{skill.skill_name}</span>
              <span className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                <span className="tabular-nums">{skill.earned} / {skill.possible} points</span>
                <span className="font-semibold tabular-nums text-foreground">{skill.percentage}%</span>
                <span>{skill.level}</span>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
