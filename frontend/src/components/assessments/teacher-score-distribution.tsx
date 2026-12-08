import type { TeacherResultListItem } from "@/lib/assessments/types";

const SCORE_RANGES = [
  { label: "0–19%", min: 0, max: 19 },
  { label: "20–39%", min: 20, max: 39 },
  { label: "40–59%", min: 40, max: 59 },
  { label: "60–79%", min: 60, max: 79 },
  { label: "80–100%", min: 80, max: 100 },
] as const;

export function hasFinalizedPoints(result: TeacherResultListItem): boolean {
  return !result.grading_pending
    && (result.status === "SCORED" || result.status === "RESULT_PUBLISHED")
    && Number.isSafeInteger(result.total_points) && result.total_points > 0
    && Number.isSafeInteger(result.earned_points) && result.earned_points >= 0
    && result.earned_points <= result.total_points;
}

export function finalizedPercentage(result: TeacherResultListItem): number | null {
  const percentage = result.percentage;
  return hasFinalizedPoints(result) && percentage !== null && Number.isInteger(percentage)
    && percentage >= 0 && percentage <= 100 ? percentage : null;
}

export function eligibleOfficialResults(
  results: TeacherResultListItem[],
): TeacherResultListItem[] {
  const seenAssignments = new Set<number>();
  return results.filter((result) => {
    if (!result.is_official || finalizedPercentage(result) === null || seenAssignments.has(result.assignment_id)) {
      return false;
    }
    seenAssignments.add(result.assignment_id);
    return true;
  });
}

export function TeacherScoreDistribution({
  results,
  snapshotOnly = false,
}: {
  results: TeacherResultListItem[];
  snapshotOnly?: boolean;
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
      className="min-w-0 rounded-xl border border-border bg-card p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="teacher-score-distribution-heading" className="text-base font-semibold">
          Official score distribution
        </h2>
        <p className="text-xs font-medium text-muted-foreground">
          {eligible.length} {eligible.length === 1 ? "result" : "results"}
        </p>
      </div>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
        {snapshotOnly ? "Official finalized scores in the loaded Results snapshot, including scores awaiting release."
          : "Official finalized scores for this assessment, including scores awaiting release."}
      </p>
      {eligible.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {snapshotOnly ? "The loaded Results snapshot contains no eligible official scores."
            : "No official scored results are available for this distribution yet."}
        </p>
      ) : (
        <ul aria-label="Official results by score range" className="mt-2.5 space-y-1.5">
          {SCORE_RANGES.map((range, index) => {
            const count = counts[index];
            const width = (count / eligible.length) * 100;
            return (
              <li key={range.label} className="grid grid-cols-[4.5rem_minmax(0,1fr)_2rem] items-center gap-2 text-xs">
                <span className="font-medium tabular-nums">{range.label}</span>
                <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-primary" style={{ width: width + "%" }} />
                </span>
                <span className="text-right font-semibold tabular-nums">{count}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
