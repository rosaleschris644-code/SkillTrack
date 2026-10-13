import type { TeacherResultListItem } from "@/lib/assessments/types";

const SCORE_RANGES = [
  { label: "0–19%", min: 0, max: 19 },
  { label: "20–39%", min: 20, max: 39 },
  { label: "40–59%", min: 40, max: 59 },
  { label: "60–79%", min: 60, max: 79 },
  { label: "80–100%", min: 80, max: 100 },
] as const;

export function eligibleOfficialResults(
  results: TeacherResultListItem[],
): TeacherResultListItem[] {
  const seenAssignments = new Set<number>();
  return results.filter((result) => {
    if (
      !result.is_official ||
      result.grading_pending ||
      !Number.isInteger(result.percentage) ||
      result.percentage === null ||
      result.percentage < 0 ||
      result.percentage > 100 ||
      seenAssignments.has(result.assignment_id)
    ) {
      return false;
    }
    seenAssignments.add(result.assignment_id);
    return true;
  });
}

export function TeacherScoreDistribution({
  results,
}: {
  results: TeacherResultListItem[];
}) {
  const eligible = eligibleOfficialResults(results);
  const counts = SCORE_RANGES.map(({ min, max }) =>
    eligible.filter(
      ({ percentage }) => percentage !== null && percentage >= min && percentage <= max,
    ).length,
  );

  return (
    <section
      aria-labelledby="teacher-score-distribution-heading"
      className="mb-6 rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] dark:border-sky-900/40 dark:shadow-none sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="teacher-score-distribution-heading"
          className="text-xl font-semibold tracking-tight text-foreground"
        >
          Official score distribution
        </h2>
        <p className="text-sm font-medium text-muted-foreground">
          {eligible.length} {eligible.length === 1 ? "result" : "results"}
        </p>
      </div>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        Official scored results for this assessment. This is not a class-wide mastery measure.
      </p>
      {eligible.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-sky-200 px-4 py-3 text-sm text-muted-foreground dark:border-sky-900/60">
          No official scored results are available for this distribution yet.
        </p>
      ) : null}
      <ul aria-label="Official results by score range" className="mt-5 space-y-3">
        {SCORE_RANGES.map((range, index) => {
          const count = counts[index];
          const width = eligible.length === 0 ? 0 : (count / eligible.length) * 100;
          return (
            <li key={range.label} className="grid grid-cols-[5.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
              <span className="font-medium tabular-nums text-foreground">{range.label}</span>
              <span
                aria-hidden="true"
                className="h-2.5 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-950/70"
              >
                <span
                  className="block h-full rounded-full bg-sky-700 transition-[width] dark:bg-sky-400"
                  style={{ width: `${width}%` }}
                />
              </span>
              <span className="text-right font-semibold tabular-nums text-foreground">
                {count}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
