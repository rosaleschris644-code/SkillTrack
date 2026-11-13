import {
  parseAcademicYearList,
  parseAcademicYearRecord,
  parseAdminDashboardSummary,
  parseTeacherMyClassesPage,
  parseTeacherClassRosterPage,
  type TeacherMyClassesPage,
  type TeacherClassRosterPage,
  parseCurriculumDeletionError,
  parseCurriculumDeletionPreview,
  parseCurriculumFrameworkList,
  parseCurriculumFrameworkRecord,
  parseCurriculumSubjectList,
  parseCurriculumSubjectRecord,
  parseGradeLevelList,
  parseGradeLevelRecord,
  parseMutationErrors,
  parseSectionList,
  parseSectionRecord,
  parseSkillList,
  parseSkillConfigList,
  parseSkillConfigRecord,
  parseStudentEnrollmentList,
  parseStudentEnrollmentRecord,
  parseSubjectList,
  parseSubjectRecord,
  parseTeachingClassList,
  parseTeachingClassRecord,
  parseTeacherClassAssignmentList,
  parseTeacherClassAssignmentRecord,
  type AcademicYearCreateInput,
  type AcademicYearField,
  type AcademicYearPatchInput,
  type AcademicYearRecord,
  type AdminDashboardSummary,
  type CurriculumDeletionError,
  type CurriculumDeletionPreview,
  type CurriculumFrameworkCreateInput,
  type CurriculumFrameworkField,
  type CurriculumFrameworkPatchInput,
  type CurriculumFrameworkRecord,
  type CurriculumSubjectCreateInput,
  type CurriculumSubjectField,
  type CurriculumSubjectPatchInput,
  type CurriculumSubjectRecord,
  type GradeLevelCreateInput,
  type GradeLevelField,
  type GradeLevelPatchInput,
  type GradeLevelRecord,
  type SectionCreateInput,
  type SectionField,
  type SectionPatchInput,
  type SectionRecord,
  type SkillRecord,
  type SkillConfigCreateInput,
  type SkillConfigField,
  type SkillConfigPatchInput,
  type SkillConfigRecord,
  type StudentEnrollmentCreateInput,
  type StudentEnrollmentField,
  type StudentEnrollmentPatchInput,
  type StudentEnrollmentRecord,
  type SubjectCreateInput,
  type SubjectField,
  type SubjectPatchInput,
  type SubjectRecord,
  type SuccessParser,
  type TeachingClassCreateInput,
  type TeachingClassField,
  type TeachingClassPatchInput,
  type TeachingClassRecord,
  type TeacherClassAssignmentCreateInput,
  type TeacherClassAssignmentField,
  type TeacherClassAssignmentPatchInput,
  type TeacherClassAssignmentRecord,
} from "@/lib/academics/types";
import {
  buildCurriculumListQuery,
  buildSkillListQuery,
  buildSkillConfigListQuery,
  type CurriculumListFilters,
  type CurriculumSubjectListFilters,
  type SkillListFilters,
  type SkillConfigListFilters,
} from "@/lib/academics/query";

export interface TeacherClassPagination {
  page?: number;
  page_size?: number;
}

export type TeacherClassPageResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number };

function teacherPaginationQuery(pagination: TeacherClassPagination): string | null {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(pagination)) {
    if (key !== "page" && key !== "page_size") return null;
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value < 1 || (key === "page_size" && value > 50)) return null;
    query.set(key, String(value));
  }
  return query.size ? `?${query}` : "";
}

function isTeacherLoadCancellation(error: unknown, signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted) || (
    typeof error === "object" && error !== null && "name" in error && error.name === "AbortError"
  );
}

async function loadTeacherAcademicPage<T>(
  path: string, parser: SuccessParser<T>, signal?: AbortSignal,
): Promise<TeacherClassPageResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, { method: "GET", credentials: "same-origin", cache: "no-store", signal });
  } catch (error) {
    if (isTeacherLoadCancellation(error, signal)) throw error;
    return { ok: false, status: 503 };
  }
  if (!response.ok) return { ok: false, status: response.status };
  let value: unknown;
  try {
    value = await response.json();
  } catch (error) {
    if (isTeacherLoadCancellation(error, signal)) throw error;
    return { ok: false, status: 502 };
  }
  const data = parser(value);
  return data ? { ok: true, status: response.status, data } : { ok: false, status: 502 };
}

export function loadTeacherMyClasses(
  pagination: TeacherClassPagination = {}, signal?: AbortSignal,
): Promise<TeacherClassPageResult<TeacherMyClassesPage>> {
  const query = teacherPaginationQuery(pagination);
  if (query === null) return Promise.resolve({ ok: false, status: 400 });
  return loadTeacherAcademicPage(`/api/academics/my-classes${query}`, parseTeacherMyClassesPage, signal);
}

export function loadTeacherClassRoster(
  teachingClassId: number, pagination: TeacherClassPagination = {}, signal?: AbortSignal,
): Promise<TeacherClassPageResult<TeacherClassRosterPage>> {
  if (!Number.isSafeInteger(teachingClassId) || teachingClassId < 1) return Promise.resolve({ ok: false, status: 404 });
  const query = teacherPaginationQuery(pagination);
  if (query === null) return Promise.resolve({ ok: false, status: 400 });
  return loadTeacherAcademicPage(`/api/academics/my-classes/${teachingClassId}/roster${query}`, (value) => {
    const data = parseTeacherClassRosterPage(value);
    return data?.teaching_class.id === teachingClassId ? data : null;
  }, signal);
}

export type SkillListResult =
  | { ok: true; status: number; data: SkillRecord[] }
  | { ok: false; status: number };

export async function loadSkillList(
  signal: AbortSignal,
  filters: SkillListFilters = {},
): Promise<SkillListResult> {
  const query = buildSkillListQuery(filters);
  const response = await fetch(`/api/academics/skills${query}`, {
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

export type AdminDashboardSummaryResult =
  | { ok: true; status: number; data: AdminDashboardSummary }
  | { ok: false; status: number };

export async function loadAdminDashboardSummary(
  signal?: AbortSignal,
): Promise<AdminDashboardSummaryResult> {
  const response = await fetch("/api/academics/admin-dashboard-summary", {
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

  const data = parseAdminDashboardSummary(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}

async function loadCurriculumList<T>(
  path: string,
  query: string,
  parser: SuccessParser<T[]>,
  signal?: AbortSignal,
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

export function loadAcademicYearList(
  signal: AbortSignal,
): Promise<CurriculumListResult<AcademicYearRecord>> {
  return loadCurriculumList(
    "/api/academics/academic-years",
    "",
    parseAcademicYearList,
    signal,
  );
}

export function loadSections(
  signal?: AbortSignal,
): Promise<CurriculumListResult<SectionRecord>> {
  return loadCurriculumList(
    "/api/academics/sections",
    "",
    parseSectionList,
    signal,
  );
}

export function loadTeachingClasses(
  signal?: AbortSignal,
): Promise<CurriculumListResult<TeachingClassRecord>> {
  return loadCurriculumList(
    "/api/academics/teaching-classes",
    "",
    parseTeachingClassList,
    signal,
  );
}

export function loadTeacherClassAssignments(
  filters: { teachingClassId?: number } = {},
  signal?: AbortSignal,
): Promise<CurriculumListResult<TeacherClassAssignmentRecord>> {
  const query =
    filters.teachingClassId === undefined
      ? ""
      : `?teaching_class=${encodeURIComponent(filters.teachingClassId)}`;
  return loadCurriculumList(
    "/api/academics/teacher-class-assignments",
    query,
    parseTeacherClassAssignmentList,
    signal,
  );
}

export function loadStudentEnrollments(
  filters: { sectionId?: number } = {},
  signal?: AbortSignal,
): Promise<CurriculumListResult<StudentEnrollmentRecord>> {
  const query =
    filters.sectionId === undefined
      ? ""
      : `?section=${encodeURIComponent(filters.sectionId)}`;
  return loadCurriculumList(
    "/api/academics/student-enrollments",
    query,
    parseStudentEnrollmentList,
    signal,
  );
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

/**
 * Active Curriculum Offerings for assessment authoring — teacher-readable,
 * distinct from loadCurriculumSubjectList (admin configuration, requires
 * IsAdminRole, supports include_inactive/other config filters). Backed by
 * /api/academics/curriculum-subjects, not /api/academics/config/....
 */
export function loadCurriculumSubjectOfferingList(
  signal: AbortSignal,
): Promise<CurriculumListResult<CurriculumSubjectRecord>> {
  return loadCurriculumList(
    "/api/academics/curriculum-subjects",
    "",
    parseCurriculumSubjectList,
    signal,
  );
}

export function loadSkillConfigs(
  filters: SkillConfigListFilters = {},
  signal?: AbortSignal,
): Promise<CurriculumListResult<SkillConfigRecord>> {
  return loadCurriculumList(
    "/api/academics/config/skills",
    buildSkillConfigListQuery(filters),
    parseSkillConfigList,
    signal,
  );
}

export async function loadSkillConfig(
  skillId: number,
  signal?: AbortSignal,
): Promise<
  | { ok: true; status: number; data: SkillConfigRecord }
  | { ok: false; status: number }
> {
  const response = await fetch(`/api/academics/config/skills/${skillId}`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (!response.ok) return { ok: false, status: response.status };
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: 502 };
  }
  const data = parseSkillConfigRecord(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}

export type AcademicsMutationResult<T, TField extends string> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      fieldErrors: Partial<Record<TField, string>>;
      nonFieldError: string | null;
    };

const GRADE_LEVEL_FIELDS = new Set<GradeLevelField>([
  "name",
  "position",
  "is_active",
]);
const ACADEMIC_YEAR_FIELDS = new Set<AcademicYearField>([
  "name",
  "starts_on",
  "ends_on",
]);
const SECTION_FIELDS = new Set<SectionField>([
  "name",
  "academic_year",
  "grade_level",
]);
const TEACHING_CLASS_FIELDS = new Set<TeachingClassField>([
  "section",
  "subject",
  "is_active",
]);
const TEACHER_CLASS_ASSIGNMENT_FIELDS =
  new Set<TeacherClassAssignmentField>([
    "teaching_class",
    "teacher",
    "role",
    "start_date",
    "end_date",
  ]);
const STUDENT_ENROLLMENT_FIELDS = new Set<StudentEnrollmentField>([
  "student",
  "section",
  "start_date",
  "end_date",
]);
const FRAMEWORK_FIELDS = new Set<CurriculumFrameworkField>([
  "version",
  "effective_from",
  "code",
  "name",
  "is_active",
]);
const SUBJECT_FIELDS = new Set<SubjectField>([
  "name",
  "parent_subject",
  "is_active",
]);
const CURRICULUM_SUBJECT_FIELDS = new Set<CurriculumSubjectField>([
  "framework",
  "subject",
  "grade_level",
  "course_type",
  "track",
  "cluster",
  "is_active",
]);
const SKILL_CONFIG_FIELDS = new Set<SkillConfigField>([
  "name",
  "is_active",
  "curriculum_subjects",
]);

async function requestAcademicsMutation<T, TField extends string>(
  path: string,
  method: "POST" | "PATCH",
  body: object,
  parser: SuccessParser<T>,
  errorFields: ReadonlySet<TField>,
  fallbackMessage: string,
  signal?: AbortSignal,
): Promise<AcademicsMutationResult<T, TField>> {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let errorValue: unknown = null;
    try {
      errorValue = await response.json();
    } catch {
      // No JSON body; parseMutationErrors safely falls back to the generic
      // message below.
    }
    const { fieldErrors, nonFieldError } = parseMutationErrors(
      errorValue,
      errorFields,
      fallbackMessage,
    );
    return { ok: false, status: response.status, fieldErrors, nonFieldError };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: fallbackMessage,
    };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : {
        ok: false,
        status: 502,
        fieldErrors: {},
        nonFieldError: fallbackMessage,
      };
}

export function createGradeLevel(
  input: GradeLevelCreateInput,
  signal: AbortSignal,
): Promise<AcademicsMutationResult<GradeLevelRecord, GradeLevelField>> {
  return requestAcademicsMutation(
    "/api/academics/config/grade-levels",
    "POST",
    input,
    parseGradeLevelRecord,
    GRADE_LEVEL_FIELDS,
    "We could not create the grade level. Please try again.",
    signal,
  );
}

export function createAcademicYear(
  input: AcademicYearCreateInput,
  signal: AbortSignal,
): Promise<AcademicsMutationResult<AcademicYearRecord, AcademicYearField>> {
  return requestAcademicsMutation(
    "/api/academics/academic-years",
    "POST",
    input,
    parseAcademicYearRecord,
    ACADEMIC_YEAR_FIELDS,
    "We could not create the School Year. Please try again.",
    signal,
  );
}

export function updateAcademicYear(
  academicYearId: number,
  input: AcademicYearPatchInput,
  signal: AbortSignal,
): Promise<AcademicsMutationResult<AcademicYearRecord, AcademicYearField>> {
  return requestAcademicsMutation(
    `/api/academics/academic-years/${academicYearId}`,
    "PATCH",
    input,
    parseAcademicYearRecord,
    ACADEMIC_YEAR_FIELDS,
    "We could not save the School Year. Please try again.",
    signal,
  );
}

export function activateAcademicYear(
  academicYearId: number,
  signal: AbortSignal,
): Promise<AcademicsMutationResult<AcademicYearRecord, AcademicYearField>> {
  return requestAcademicsMutation(
    `/api/academics/academic-years/${academicYearId}/activate`,
    "POST",
    {},
    parseAcademicYearRecord,
    ACADEMIC_YEAR_FIELDS,
    "We could not activate the School Year. Please try again.",
    signal,
  );
}

export function createSection(
  input: SectionCreateInput,
  signal?: AbortSignal,
): Promise<AcademicsMutationResult<SectionRecord, SectionField>> {
  return requestAcademicsMutation(
    "/api/academics/sections",
    "POST",
    input,
    parseSectionRecord,
    SECTION_FIELDS,
    "We could not create the section. Please try again.",
    signal,
  );
}

export function updateSection(
  sectionId: number,
  input: SectionPatchInput,
  signal?: AbortSignal,
): Promise<AcademicsMutationResult<SectionRecord, SectionField>> {
  return requestAcademicsMutation(
    `/api/academics/sections/${sectionId}`,
    "PATCH",
    input,
    parseSectionRecord,
    SECTION_FIELDS,
    "We could not save the section. Please try again.",
    signal,
  );
}

export function createTeachingClass(
  input: TeachingClassCreateInput,
  signal?: AbortSignal,
): Promise<
  AcademicsMutationResult<TeachingClassRecord, TeachingClassField>
> {
  return requestAcademicsMutation(
    "/api/academics/teaching-classes",
    "POST",
    input,
    parseTeachingClassRecord,
    TEACHING_CLASS_FIELDS,
    "We could not create the class. Please try again.",
    signal,
  );
}

export function updateTeachingClass(
  teachingClassId: number,
  input: TeachingClassPatchInput,
  signal?: AbortSignal,
): Promise<
  AcademicsMutationResult<TeachingClassRecord, TeachingClassField>
> {
  return requestAcademicsMutation(
    `/api/academics/teaching-classes/${teachingClassId}`,
    "PATCH",
    input,
    parseTeachingClassRecord,
    TEACHING_CLASS_FIELDS,
    "We could not save the class. Please try again.",
    signal,
  );
}

export function createTeacherClassAssignment(
  input: TeacherClassAssignmentCreateInput,
  signal?: AbortSignal,
): Promise<
  AcademicsMutationResult<
    TeacherClassAssignmentRecord,
    TeacherClassAssignmentField
  >
> {
  return requestAcademicsMutation(
    "/api/academics/teacher-class-assignments",
    "POST",
    input,
    parseTeacherClassAssignmentRecord,
    TEACHER_CLASS_ASSIGNMENT_FIELDS,
    "We could not create the teacher assignment. Please try again.",
    signal,
  );
}

export function updateTeacherClassAssignment(
  assignmentId: number,
  input: TeacherClassAssignmentPatchInput,
  signal?: AbortSignal,
): Promise<
  AcademicsMutationResult<
    TeacherClassAssignmentRecord,
    TeacherClassAssignmentField
  >
> {
  return requestAcademicsMutation(
    `/api/academics/teacher-class-assignments/${assignmentId}`,
    "PATCH",
    input,
    parseTeacherClassAssignmentRecord,
    TEACHER_CLASS_ASSIGNMENT_FIELDS,
    "We could not save the teacher assignment. Please try again.",
    signal,
  );
}

export function createStudentEnrollment(
  input: StudentEnrollmentCreateInput,
  signal?: AbortSignal,
): Promise<AcademicsMutationResult<StudentEnrollmentRecord, StudentEnrollmentField>> {
  return requestAcademicsMutation(
    "/api/academics/student-enrollments",
    "POST",
    input,
    parseStudentEnrollmentRecord,
    STUDENT_ENROLLMENT_FIELDS,
    "We could not create the student enrollment. Please try again.",
    signal,
  );
}

export function updateStudentEnrollment(
  enrollmentId: number,
  input: StudentEnrollmentPatchInput,
  signal?: AbortSignal,
): Promise<AcademicsMutationResult<StudentEnrollmentRecord, StudentEnrollmentField>> {
  return requestAcademicsMutation(
    `/api/academics/student-enrollments/${enrollmentId}`,
    "PATCH",
    input,
    parseStudentEnrollmentRecord,
    STUDENT_ENROLLMENT_FIELDS,
    "We could not save the student enrollment. Please try again.",
    signal,
  );
}

export type TeacherClassAssignmentDeleteResult =
  | { ok: true; status: 204 }
  | {
      ok: false;
      status: number;
      fieldErrors: Partial<Record<TeacherClassAssignmentField, string>>;
      nonFieldError: string | null;
    };

export async function deleteTeacherClassAssignment(
  assignmentId: number,
  signal?: AbortSignal,
): Promise<TeacherClassAssignmentDeleteResult> {
  const fallbackMessage =
    "We could not delete the teacher assignment. Please try again.";
  const response = await fetch(
    `/api/academics/teacher-class-assignments/${assignmentId}`,
    {
      method: "DELETE",
      credentials: "same-origin",
      cache: "no-store",
      signal,
    },
  );

  if (response.status === 204) {
    return { ok: true, status: 204 };
  }

  let errorValue: unknown = null;
  try {
    errorValue = await response.json();
  } catch {
    // No JSON body; parseMutationErrors safely supplies the fallback.
  }
  const { fieldErrors, nonFieldError } = parseMutationErrors(
    errorValue,
    TEACHER_CLASS_ASSIGNMENT_FIELDS,
    fallbackMessage,
  );
  return {
    ok: false,
    status: response.status,
    fieldErrors,
    nonFieldError,
  };
}

export function updateGradeLevel(
  gradeLevelId: number,
  input: GradeLevelPatchInput,
  signal: AbortSignal,
): Promise<AcademicsMutationResult<GradeLevelRecord, GradeLevelField>> {
  return requestAcademicsMutation(
    `/api/academics/config/grade-levels/${gradeLevelId}`,
    "PATCH",
    input,
    parseGradeLevelRecord,
    GRADE_LEVEL_FIELDS,
    "We could not save the grade level. Please try again.",
    signal,
  );
}

export function createCurriculumFramework(
  input: CurriculumFrameworkCreateInput,
  signal: AbortSignal,
): Promise<
  AcademicsMutationResult<CurriculumFrameworkRecord, CurriculumFrameworkField>
> {
  return requestAcademicsMutation(
    "/api/academics/config/frameworks",
    "POST",
    input,
    parseCurriculumFrameworkRecord,
    FRAMEWORK_FIELDS,
    "We could not create the curriculum framework. Please try again.",
    signal,
  );
}

export function updateCurriculumFramework(
  frameworkId: number,
  input: CurriculumFrameworkPatchInput,
  signal: AbortSignal,
): Promise<
  AcademicsMutationResult<CurriculumFrameworkRecord, CurriculumFrameworkField>
> {
  return requestAcademicsMutation(
    `/api/academics/config/frameworks/${frameworkId}`,
    "PATCH",
    input,
    parseCurriculumFrameworkRecord,
    FRAMEWORK_FIELDS,
    "We could not save the curriculum framework. Please try again.",
    signal,
  );
}

export function createSubject(
  input: SubjectCreateInput,
  signal: AbortSignal,
): Promise<AcademicsMutationResult<SubjectRecord, SubjectField>> {
  return requestAcademicsMutation(
    "/api/academics/config/subjects",
    "POST",
    input,
    parseSubjectRecord,
    SUBJECT_FIELDS,
    "We could not create the subject. Please try again.",
    signal,
  );
}

export function updateSubject(
  subjectId: number,
  input: SubjectPatchInput,
  signal: AbortSignal,
): Promise<AcademicsMutationResult<SubjectRecord, SubjectField>> {
  return requestAcademicsMutation(
    `/api/academics/config/subjects/${subjectId}`,
    "PATCH",
    input,
    parseSubjectRecord,
    SUBJECT_FIELDS,
    "We could not save the subject. Please try again.",
    signal,
  );
}

export function createCurriculumSubject(
  input: CurriculumSubjectCreateInput,
  signal: AbortSignal,
): Promise<
  AcademicsMutationResult<CurriculumSubjectRecord, CurriculumSubjectField>
> {
  return requestAcademicsMutation(
    "/api/academics/config/curriculum-subjects",
    "POST",
    input,
    parseCurriculumSubjectRecord,
    CURRICULUM_SUBJECT_FIELDS,
    "We could not create the curriculum offering. Please try again.",
    signal,
  );
}

export function updateCurriculumSubject(
  curriculumSubjectId: number,
  input: CurriculumSubjectPatchInput,
  signal: AbortSignal,
): Promise<
  AcademicsMutationResult<CurriculumSubjectRecord, CurriculumSubjectField>
> {
  return requestAcademicsMutation(
    `/api/academics/config/curriculum-subjects/${curriculumSubjectId}`,
    "PATCH",
    input,
    parseCurriculumSubjectRecord,
    CURRICULUM_SUBJECT_FIELDS,
    "We could not save the curriculum offering. Please try again.",
    signal,
  );
}

export function createSkillConfig(
  input: SkillConfigCreateInput,
  signal?: AbortSignal,
): Promise<AcademicsMutationResult<SkillConfigRecord, SkillConfigField>> {
  return requestAcademicsMutation(
    "/api/academics/config/skills",
    "POST",
    input,
    parseSkillConfigRecord,
    SKILL_CONFIG_FIELDS,
    "We could not create the skill. Please try again.",
    signal,
  );
}

export function updateSkillConfig(
  skillId: number,
  input: SkillConfigPatchInput,
  signal?: AbortSignal,
): Promise<AcademicsMutationResult<SkillConfigRecord, SkillConfigField>> {
  return requestAcademicsMutation(
    `/api/academics/config/skills/${skillId}`,
    "PATCH",
    input,
    parseSkillConfigRecord,
    SKILL_CONFIG_FIELDS,
    "We could not save the skill. Please try again.",
    signal,
  );
}

export type CurriculumDeletionPreviewResult =
  | { ok: true; status: number; data: CurriculumDeletionPreview }
  | { ok: false; status: number };

async function loadCurriculumDeletionPreview(
  path: string,
  signal: AbortSignal,
): Promise<CurriculumDeletionPreviewResult> {
  const response = await fetch(path, {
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

  const data = parseCurriculumDeletionPreview(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502 };
}

export function previewGradeLevelDeletion(
  gradeLevelId: number,
  signal: AbortSignal,
): Promise<CurriculumDeletionPreviewResult> {
  return loadCurriculumDeletionPreview(
    `/api/academics/config/grade-levels/${gradeLevelId}/deletion-preview`,
    signal,
  );
}

export function previewFrameworkDeletion(
  frameworkId: number,
  signal: AbortSignal,
): Promise<CurriculumDeletionPreviewResult> {
  return loadCurriculumDeletionPreview(
    `/api/academics/config/frameworks/${frameworkId}/deletion-preview`,
    signal,
  );
}

export function previewSubjectDeletion(
  subjectId: number,
  signal: AbortSignal,
): Promise<CurriculumDeletionPreviewResult> {
  return loadCurriculumDeletionPreview(
    `/api/academics/config/subjects/${subjectId}/deletion-preview`,
    signal,
  );
}

export function previewCurriculumSubjectDeletion(
  curriculumSubjectId: number,
  signal: AbortSignal,
): Promise<CurriculumDeletionPreviewResult> {
  return loadCurriculumDeletionPreview(
    `/api/academics/config/curriculum-subjects/${curriculumSubjectId}/deletion-preview`,
    signal,
  );
}

export function previewSkillDeletion(
  skillId: number,
  signal: AbortSignal,
): Promise<CurriculumDeletionPreviewResult> {
  return loadCurriculumDeletionPreview(
    `/api/academics/config/skills/${skillId}/deletion-preview`,
    signal,
  );
}

export type CurriculumDeleteResult =
  | { ok: true; status: number }
  | { ok: false; status: number; error: CurriculumDeletionError };

/**
 * Sends a bodyless DELETE and treats only 204 as success — 409 conflicts
 * (active_record/has_dependencies/deletion_conflict), 401/403/404, and
 * malformed/empty error bodies are all routed through
 * parseCurriculumDeletionError rather than parseMutationErrors, since the
 * deletion error contract's `code`/`blocker_count`/`dependencies` keys have
 * no equivalent in the field-keyed mutation contract.
 */
async function requestCurriculumDelete(
  path: string,
  fallbackMessage: string,
  signal: AbortSignal,
): Promise<CurriculumDeleteResult> {
  const response = await fetch(path, {
    method: "DELETE",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  if (response.status === 204) {
    return { ok: true, status: 204 };
  }

  let errorValue: unknown = null;
  try {
    errorValue = await response.json();
  } catch {
    // No JSON body; parseCurriculumDeletionError safely falls back.
  }

  return {
    ok: false,
    status: response.status,
    error: parseCurriculumDeletionError(
      errorValue,
      response.status,
      fallbackMessage,
    ),
  };
}

export function deleteGradeLevel(
  gradeLevelId: number,
  signal: AbortSignal,
): Promise<CurriculumDeleteResult> {
  return requestCurriculumDelete(
    `/api/academics/config/grade-levels/${gradeLevelId}`,
    "We could not delete the grade level. Please try again.",
    signal,
  );
}

export function deleteFramework(
  frameworkId: number,
  signal: AbortSignal,
): Promise<CurriculumDeleteResult> {
  return requestCurriculumDelete(
    `/api/academics/config/frameworks/${frameworkId}`,
    "We could not delete the curriculum framework. Please try again.",
    signal,
  );
}

export function deleteSubject(
  subjectId: number,
  signal: AbortSignal,
): Promise<CurriculumDeleteResult> {
  return requestCurriculumDelete(
    `/api/academics/config/subjects/${subjectId}`,
    "We could not delete the subject. Please try again.",
    signal,
  );
}

export function deleteCurriculumSubject(
  curriculumSubjectId: number,
  signal: AbortSignal,
): Promise<CurriculumDeleteResult> {
  return requestCurriculumDelete(
    `/api/academics/config/curriculum-subjects/${curriculumSubjectId}`,
    "We could not delete the curriculum offering. Please try again.",
    signal,
  );
}

export function deleteSkill(
  skillId: number,
  signal: AbortSignal,
): Promise<CurriculumDeleteResult> {
  return requestCurriculumDelete(
    `/api/academics/config/skills/${skillId}`,
    "We could not delete the skill. Please try again.",
    signal,
  );
}
