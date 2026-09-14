export interface CurriculumListFilters {
  includeInactive?: boolean;
}

export interface SkillListFilters {
  curriculumSubjectId?: number;
}

export interface SkillConfigListFilters extends CurriculumListFilters {
  search?: string;
  curriculumSubjectId?: number;
}

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

/**
 * Builds the Skill-list query string. Throws synchronously on an invalid
 * programmatic curriculumSubjectId (zero, negative, decimal, NaN, Infinity)
 * rather than sending it — the Next.js proxy still forwards raw *browser*
 * query values unvalidated so the backend's 400 response stays testable and
 * authoritative; this guard only protects against a caller-side bug.
 */
export function buildSkillListQuery(filters: SkillListFilters): string {
  const params = new URLSearchParams();

  if (filters.curriculumSubjectId !== undefined) {
    if (!isPositiveInteger(filters.curriculumSubjectId)) {
      throw new RangeError(
        "curriculumSubjectId must be a positive integer.",
      );
    }
    params.set("curriculum_subject", String(filters.curriculumSubjectId));
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}

export function buildSkillConfigListQuery(
  filters: SkillConfigListFilters,
): string {
  const params = new URLSearchParams();
  if (filters.includeInactive) {
    params.set("include_inactive", "true");
  }
  if (filters.search) {
    params.set("search", filters.search);
  }
  if (filters.curriculumSubjectId !== undefined) {
    if (!isPositiveInteger(filters.curriculumSubjectId)) {
      throw new RangeError("curriculumSubjectId must be a positive integer.");
    }
    params.set(
      "curriculum_subject",
      String(filters.curriculumSubjectId),
    );
  }
  const query = params.toString();
  return query ? `?${query}` : "";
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
