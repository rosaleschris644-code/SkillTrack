export interface CurriculumListFilters {
  includeInactive?: boolean;
}

export interface CurriculumSubjectListFilters extends CurriculumListFilters {
  framework?: number;
  gradeLevel?: number;
  subject?: number;
  courseType?: string;
  track?: string;
}

/**
 * Only appends a param when it carries real filtering intent — an absent,
 * false, or empty value is simply omitted rather than sent as "false" or
 * "" so the backend's own defaults (active-only, unfiltered) apply.
 */
export function buildCurriculumListQuery(
  filters: CurriculumSubjectListFilters,
): string {
  const params = new URLSearchParams();

  if (filters.includeInactive) {
    params.set("include_inactive", "true");
  }
  if (filters.framework !== undefined) {
    params.set("framework", String(filters.framework));
  }
  if (filters.gradeLevel !== undefined) {
    params.set("grade_level", String(filters.gradeLevel));
  }
  if (filters.subject !== undefined) {
    params.set("subject", String(filters.subject));
  }
  if (filters.courseType) {
    params.set("course_type", filters.courseType);
  }
  if (filters.track) {
    params.set("track", filters.track);
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}
