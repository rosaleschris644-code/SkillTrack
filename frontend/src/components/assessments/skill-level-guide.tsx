const LEVELS = [
  { range: "0–59%", level: "Needs Improvement", explanation: "This skill needs further practice based on this assessment." },
  { range: "60–79%", level: "Developing", explanation: "This skill is developing; further practice can help." },
  { range: "80–100%", level: "Proficient", explanation: "This assessment shows proficient performance in this skill." },
] as const;

/** Explains official bands only; never calculates or changes a result. */
export function SkillLevelGuide() {
  return (
    <section aria-label="Skill level guide" className="mt-4 min-w-0 max-w-full rounded-xl border border-sky-100 bg-muted/20 p-3 sm:p-4 dark:border-sky-900/40">
      <h3 className="text-sm font-semibold text-foreground">Skill level guide</h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        Each skill’s level uses the percentage reported by SkillTrack for points earned relative to the points available for that skill.
      </p>
      <table className="mt-3 w-full table-fixed text-left text-xs leading-5 sm:text-sm">
        <caption className="sr-only">Skill performance bands for this assessment</caption>
        <thead className="border-b border-border text-muted-foreground">
          <tr>
            <th scope="col" className="w-1/4 px-2 py-2 [overflow-wrap:anywhere]">Percentage range</th>
            <th scope="col" className="w-1/3 px-2 py-2 [overflow-wrap:anywhere]">Level</th>
            <th scope="col" className="px-2 py-2 [overflow-wrap:anywhere]">Meaning</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border text-foreground">
          {LEVELS.map(({ range, level, explanation }) => (
            <tr key={level} className="align-top">
              <td className="px-2 py-2 tabular-nums [overflow-wrap:anywhere]">{range}</td>
              <th scope="row" className="px-2 py-2 font-medium [overflow-wrap:anywhere]">{level}</th>
              <td className="px-2 py-2 [overflow-wrap:anywhere]">{explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        Example: 1/2 points = 50%, therefore Needs Improvement because it falls within the 0–59% range.
        {" "}Not every percentage is attainable with every set of available points.
      </p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        These bands describe this assessment, not lifetime mastery. This guide is separate from essay grading rubrics and Teacher feedback.
      </p>
    </section>
  );
}
