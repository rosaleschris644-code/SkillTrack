/**
 * Cosmetic label mapping only — every known value the backend documents is
 * mapped to a friendlier label, but any value not in this map (a future
 * addition, or any value this UI hasn't been updated for) safely falls back
 * to the raw API value rather than being hidden or mislabeled.
 */
export const COURSE_TYPE_LABELS: Record<string, string> = {
  CORE: "Core",
  ACADEMIC_ELECTIVE: "Academic elective",
  TECH_PRO_ELECTIVE: "Tech-Pro elective",
};

export const TRACK_LABELS: Record<string, string> = {
  ACADEMIC: "Academic",
  TECH_PRO: "Tech-Pro",
};

const UNCLASSIFIED_PLACEHOLDER = "Unclassified";
const BLANK_PLACEHOLDER = "—";

export function formatCourseType(value: string | null): string {
  if (value === null) return UNCLASSIFIED_PLACEHOLDER;
  return COURSE_TYPE_LABELS[value] ?? value;
}

export function formatTrack(value: string | null): string {
  if (value === null) return BLANK_PLACEHOLDER;
  return TRACK_LABELS[value] ?? value;
}

export function formatCluster(value: string): string {
  return value.trim() === "" ? BLANK_PLACEHOLDER : value;
}
