import {
  parseCurriculumFrameworkList,
  parseCurriculumSubjectList,
  parseGradeLevelList,
  parseSkillList,
  parseSubjectList,
  type CurriculumFrameworkRecord,
  type CurriculumSubjectRecord,
  type GradeLevelRecord,
  type SkillRecord,
  type SubjectRecord,
  type SuccessParser,
} from "@/lib/academics/types";
import {
  buildCurriculumListQuery,
  type CurriculumListFilters,
  type CurriculumSubjectListFilters,
} from "@/lib/academics/query";

export type SkillListResult =
  | { ok: true; status: number; data: SkillRecord[] }
  | { ok: false; status: number };

export async function loadSkillList(
  signal: AbortSignal,
): Promise<SkillListResult> {
  const response = await fetch("/api/academics/skills", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    return { ok: false, status: response.status };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: 502 };
  }

  const data = parseSkillList(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}

export type CurriculumListResult<T> =
  | { ok: true; status: number; data: T[] }
  | { ok: false; status: number };

async function loadCurriculumList<T>(
  path: string,
  query: string,
  parser: SuccessParser<T[]>,
  signal: AbortSignal,
): Promise<CurriculumListResult<T>> {
  const response = await fetch(`${path}${query}`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    return { ok: false, status: response.status };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: 502 };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}

export function loadGradeLevelList(
  filters: CurriculumListFilters,
  signal: AbortSignal,
): Promise<CurriculumListResult<GradeLevelRecord>> {
  return loadCurriculumList(
    "/api/academics/config/grade-levels",
    buildCurriculumListQuery(filters),
    parseGradeLevelList,
    signal,
  );
}

export function loadSubjectList(
  filters: CurriculumListFilters,
  signal: AbortSignal,
): Promise<CurriculumListResult<SubjectRecord>> {
  return loadCurriculumList(
    "/api/academics/config/subjects",
    buildCurriculumListQuery(filters),
    parseSubjectList,
    signal,
  );
}

export function loadCurriculumFrameworkList(
  filters: CurriculumListFilters,
  signal: AbortSignal,
): Promise<CurriculumListResult<CurriculumFrameworkRecord>> {
  return loadCurriculumList(
    "/api/academics/config/frameworks",
    buildCurriculumListQuery(filters),
    parseCurriculumFrameworkList,
    signal,
  );
}

export function loadCurriculumSubjectList(
  filters: CurriculumSubjectListFilters,
  signal: AbortSignal,
): Promise<CurriculumListResult<CurriculumSubjectRecord>> {
  return loadCurriculumList(
    "/api/academics/config/curriculum-subjects",
    buildCurriculumListQuery(filters),
    parseCurriculumSubjectList,
    signal,
  );
}
