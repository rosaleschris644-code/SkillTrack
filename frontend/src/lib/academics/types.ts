export interface SkillRecord {
  id: number;
  name: string;
}

export type SuccessParser<T> = (value: unknown) => T | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntegerAtLeast(value: unknown, minimum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minimum
  );
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isDateOnlyString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function hasExactKeys(
  value: Record<string, unknown>,
  expectedKeys: readonly string[],
): boolean {
  const actualKeys = Object.keys(value);
  return (
    actualKeys.length === expectedKeys.length &&
    expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
  );
}

function isSafeIntegerAtLeast(
  value: unknown,
  minimum: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum
  );
}

export interface TeacherClassNamedMetadata {
  id: number;
  name: string;
}

export interface TeacherMyClass {
  id: number;
  academic_year: TeacherClassNamedMetadata & { starts_on: string; ends_on: string };
  section: TeacherClassNamedMetadata;
  grade_level: TeacherClassNamedMetadata;
  subject: TeacherClassNamedMetadata;
  teacher_assignment: {
    id: number;
    role: "PRIMARY" | "CO_TEACHER";
    start_date: string;
    effective_end_date: string;
    status: "CURRENT" | "UPCOMING";
  };
  roster_available: boolean;
}

export interface TeacherAcademicPage<T> {
  as_of: string;
  page: number;
  page_size: number;
  total: number;
  results: T[];
}

export type TeacherMyClassesPage = TeacherAcademicPage<TeacherMyClass>;

export interface TeacherRosterStudent {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
}

export interface TeacherClassRosterPage extends TeacherAcademicPage<TeacherRosterStudent> {
  teaching_class: TeacherMyClass;
}

function isTeacherClassDate(value: unknown): value is string {
  return isDateOnlyString(value) && !value.startsWith("0000-");
}

function parseTeacherClassNamedMetadata(value: unknown): TeacherClassNamedMetadata | null {
  if (!isRecord(value) || !hasExactKeys(value, ["id", "name"])
    || !isSafeIntegerAtLeast(value.id, 1) || !isString(value.name)) {
    return null;
  }
  return { id: value.id, name: value.name };
}

export function parseTeacherMyClass(value: unknown): TeacherMyClass | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "id", "academic_year", "section", "grade_level", "subject", "teacher_assignment", "roster_available",
  ]) || !isSafeIntegerAtLeast(value.id, 1) || typeof value.roster_available !== "boolean") {
    return null;
  }
  const year = value.academic_year;
  const assignment = value.teacher_assignment;
  const section = parseTeacherClassNamedMetadata(value.section);
  const grade = parseTeacherClassNamedMetadata(value.grade_level);
  const subject = parseTeacherClassNamedMetadata(value.subject);
  if (!section || !grade || !subject
    || !isRecord(year) || !hasExactKeys(year, ["id", "name", "starts_on", "ends_on"])
    || !isSafeIntegerAtLeast(year.id, 1) || !isString(year.name)
    || !isTeacherClassDate(year.starts_on) || !isTeacherClassDate(year.ends_on)
    || !isRecord(assignment) || !hasExactKeys(assignment, ["id", "role", "start_date", "effective_end_date", "status"])
    || !isSafeIntegerAtLeast(assignment.id, 1)
    || (assignment.role !== "PRIMARY" && assignment.role !== "CO_TEACHER")
    || (assignment.status !== "CURRENT" && assignment.status !== "UPCOMING")
    || !isTeacherClassDate(assignment.start_date) || !isTeacherClassDate(assignment.effective_end_date)) {
    return null;
  }
  return {
    id: value.id,
    academic_year: { id: year.id, name: year.name, starts_on: year.starts_on, ends_on: year.ends_on },
    section, grade_level: grade, subject,
    teacher_assignment: {
      id: assignment.id, role: assignment.role, start_date: assignment.start_date,
      effective_end_date: assignment.effective_end_date, status: assignment.status,
    },
    roster_available: value.roster_available,
  };
}

function parseTeacherAcademicPage<T extends { id: number }>(
  value: unknown, parser: SuccessParser<T>, keys: readonly string[],
): TeacherAcademicPage<T> | null {
  if (!isRecord(value) || !hasExactKeys(value, keys)
    || !isTeacherClassDate(value.as_of) || !isSafeIntegerAtLeast(value.page, 1)
    || !isSafeIntegerAtLeast(value.page_size, 1) || value.page_size > 50
    || !isSafeIntegerAtLeast(value.total, 0)
    || !Array.isArray(value.results) || value.results.length > value.page_size) {
    return null;
  }
  const results: T[] = [];
  const ids = new Set<number>();
  for (const item of value.results) {
    const parsed = parser(item);
    if (!parsed || ids.has(parsed.id)) return null;
    ids.add(parsed.id);
    results.push(parsed);
  }
  // Count and page reads are not a locked snapshot; do not infer membership
  // or authorization from total, dates, or roster_available here.
  return { as_of: value.as_of, page: value.page, page_size: value.page_size, total: value.total, results };
}

export function parseTeacherMyClassesPage(value: unknown): TeacherMyClassesPage | null {
  return parseTeacherAcademicPage(value, parseTeacherMyClass, ["as_of", "page", "page_size", "total", "results"]);
}

function parseTeacherRosterStudent(value: unknown): TeacherRosterStudent | null {
  if (!isRecord(value) || !hasExactKeys(value, ["id", "username", "first_name", "last_name"])
    || !isSafeIntegerAtLeast(value.id, 1) || !isString(value.username)
    || !isString(value.first_name) || !isString(value.last_name)) return null;
  return { id: value.id, username: value.username, first_name: value.first_name, last_name: value.last_name };
}

export function parseTeacherClassRosterPage(value: unknown): TeacherClassRosterPage | null {
  const page = parseTeacherAcademicPage(value, parseTeacherRosterStudent,
    ["as_of", "page", "page_size", "total", "teaching_class", "results"]);
  if (!page || !isRecord(value)) return null;
  const teachingClass = parseTeacherMyClass(value.teaching_class);
  return teachingClass ? { ...page, teaching_class: teachingClass } : null;
}

function isAdminDashboardDate(value: unknown): value is string {
  return isDateOnlyString(value) && !value.startsWith("0000-");
}

export type AdminDashboardAcademicYearState =
  | "UPCOMING"
  | "CURRENT"
  | "ENDED";

export interface AdminDashboardAcademicYear {
  id: number;
  name: string;
  starts_on: string;
  ends_on: string;
  state: AdminDashboardAcademicYearState;
}

export interface AdminDashboardSchoolSetup {
  sections_total: number | null;
  sections_without_active_classes: number | null;
  active_teaching_classes_total: number | null;
  active_teaching_classes_without_primary_teacher: number | null;
  active_students_total: number;
  active_students_without_relevant_enrollment: number | null;
}

export interface AdminDashboardCurriculum {
  effective_active_offerings_total: number;
  effective_active_offerings_without_active_skills: number;
  active_year_grade_levels_without_offerings: number | null;
}

export interface AdminDashboardAccounts {
  managed_accounts_awaiting_setup: number;
}

export interface AdminDashboardSummary {
  active_academic_year: AdminDashboardAcademicYear | null;
  operational_reference_date: string | null;
  school_setup: AdminDashboardSchoolSetup;
  curriculum: AdminDashboardCurriculum;
  accounts: AdminDashboardAccounts;
}

const ADMIN_DASHBOARD_TOP_LEVEL_KEYS = [
  "active_academic_year",
  "operational_reference_date",
  "school_setup",
  "curriculum",
  "accounts",
] as const;

const ADMIN_DASHBOARD_YEAR_KEYS = [
  "id",
  "name",
  "starts_on",
  "ends_on",
  "state",
] as const;

const ADMIN_DASHBOARD_SCHOOL_SETUP_KEYS = [
  "sections_total",
  "sections_without_active_classes",
  "active_teaching_classes_total",
  "active_teaching_classes_without_primary_teacher",
  "active_students_total",
  "active_students_without_relevant_enrollment",
] as const;

const ADMIN_DASHBOARD_CURRICULUM_KEYS = [
  "effective_active_offerings_total",
  "effective_active_offerings_without_active_skills",
  "active_year_grade_levels_without_offerings",
] as const;

const ADMIN_DASHBOARD_ACCOUNTS_KEYS = [
  "managed_accounts_awaiting_setup",
] as const;

function parseAdminDashboardYear(
  value: unknown,
): AdminDashboardAcademicYear | null {
  if (!isRecord(value) || !hasExactKeys(value, ADMIN_DASHBOARD_YEAR_KEYS)) {
    return null;
  }

  const { id, name, starts_on, ends_on, state } = value;
  if (
    !isSafeIntegerAtLeast(id, 1) ||
    !isString(name) ||
    !isAdminDashboardDate(starts_on) ||
    !isAdminDashboardDate(ends_on) ||
    starts_on >= ends_on ||
    (state !== "UPCOMING" && state !== "CURRENT" && state !== "ENDED")
  ) {
    return null;
  }

  return { id, name, starts_on, ends_on, state };
}

function isNullableNonnegativeSafeInteger(
  value: unknown,
): value is number | null {
  return value === null || isSafeIntegerAtLeast(value, 0);
}

export function parseAdminDashboardSummary(
  value: unknown,
): AdminDashboardSummary | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ADMIN_DASHBOARD_TOP_LEVEL_KEYS) ||
    !isRecord(value.school_setup) ||
    !hasExactKeys(value.school_setup, ADMIN_DASHBOARD_SCHOOL_SETUP_KEYS) ||
    !isRecord(value.curriculum) ||
    !hasExactKeys(value.curriculum, ADMIN_DASHBOARD_CURRICULUM_KEYS) ||
    !isRecord(value.accounts) ||
    !hasExactKeys(value.accounts, ADMIN_DASHBOARD_ACCOUNTS_KEYS)
  ) {
    return null;
  }

  const year =
    value.active_academic_year === null
      ? null
      : parseAdminDashboardYear(value.active_academic_year);
  if (value.active_academic_year !== null && year === null) {
    return null;
  }

  const referenceDate = value.operational_reference_date;
  if (referenceDate !== null && !isAdminDashboardDate(referenceDate)) {
    return null;
  }

  const school = value.school_setup;
  const curriculum = value.curriculum;
  const accounts = value.accounts;
  if (
    !isNullableNonnegativeSafeInteger(school.sections_total) ||
    !isNullableNonnegativeSafeInteger(school.sections_without_active_classes) ||
    !isNullableNonnegativeSafeInteger(school.active_teaching_classes_total) ||
    !isNullableNonnegativeSafeInteger(
      school.active_teaching_classes_without_primary_teacher,
    ) ||
    !isSafeIntegerAtLeast(school.active_students_total, 0) ||
    !isNullableNonnegativeSafeInteger(
      school.active_students_without_relevant_enrollment,
    ) ||
    !isSafeIntegerAtLeast(curriculum.effective_active_offerings_total, 0) ||
    !isSafeIntegerAtLeast(
      curriculum.effective_active_offerings_without_active_skills,
      0,
    ) ||
    !isNullableNonnegativeSafeInteger(
      curriculum.active_year_grade_levels_without_offerings,
    ) ||
    !isSafeIntegerAtLeast(accounts.managed_accounts_awaiting_setup, 0)
  ) {
    return null;
  }

  const requiresYearScopedCounts =
    year !== null && (year.state === "CURRENT" || year.state === "UPCOMING");
  const yearScopedCounts = [
    school.sections_total,
    school.sections_without_active_classes,
    school.active_teaching_classes_total,
    school.active_teaching_classes_without_primary_teacher,
    school.active_students_without_relevant_enrollment,
    curriculum.active_year_grade_levels_without_offerings,
  ];
  if (
    yearScopedCounts.some((count) =>
      requiresYearScopedCounts ? count === null : count !== null,
    )
  ) {
    return null;
  }

  if (
    year === null || year.state === "ENDED"
      ? referenceDate !== null
      : referenceDate === null ||
        (year.state === "UPCOMING"
          ? referenceDate !== year.starts_on
          : referenceDate < year.starts_on || referenceDate > year.ends_on)
  ) {
    return null;
  }

  if (
    (school.sections_total !== null &&
      school.sections_without_active_classes! > school.sections_total) ||
    (school.active_teaching_classes_total !== null &&
      school.active_teaching_classes_without_primary_teacher! >
        school.active_teaching_classes_total) ||
    (school.active_students_without_relevant_enrollment !== null &&
      school.active_students_without_relevant_enrollment >
        school.active_students_total) ||
    curriculum.effective_active_offerings_without_active_skills >
      curriculum.effective_active_offerings_total
  ) {
    return null;
  }

  return {
    active_academic_year: year,
    operational_reference_date: referenceDate,
    school_setup: {
      sections_total: school.sections_total,
      sections_without_active_classes: school.sections_without_active_classes,
      active_teaching_classes_total: school.active_teaching_classes_total,
      active_teaching_classes_without_primary_teacher:
        school.active_teaching_classes_without_primary_teacher,
      active_students_total: school.active_students_total,
      active_students_without_relevant_enrollment:
        school.active_students_without_relevant_enrollment,
    },
    curriculum: {
      effective_active_offerings_total:
        curriculum.effective_active_offerings_total,
      effective_active_offerings_without_active_skills:
        curriculum.effective_active_offerings_without_active_skills,
      active_year_grade_levels_without_offerings:
        curriculum.active_year_grade_levels_without_offerings,
    },
    accounts: {
      managed_accounts_awaiting_setup:
        accounts.managed_accounts_awaiting_setup,
    },
  };
}

export function parseSkillRecord(value: unknown): SkillRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name } = value;
  if (!isIntegerAtLeast(id, 1) || !isString(name)) {
    return null;
  }

  return { id, name };
}

function parseArray<T>(
  value: unknown,
  parser: SuccessParser<T>,
): T[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const parsed = [];
  for (const item of value) {
    const parsedItem = parser(item);
    if (!parsedItem) {
      return null;
    }
    parsed.push(parsedItem);
  }

  return parsed;
}

export function parseSkillList(value: unknown): SkillRecord[] | null {
  return parseArray(value, parseSkillRecord);
}

export interface AcademicYearRecord {
  id: number;
  name: string;
  starts_on: string;
  ends_on: string;
  is_active: boolean;
}

export function parseAcademicYearRecord(
  value: unknown,
): AcademicYearRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name, starts_on, ends_on, is_active } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(name) ||
    !isDateOnlyString(starts_on) ||
    !isDateOnlyString(ends_on) ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  return { id, name, starts_on, ends_on, is_active };
}

export function parseAcademicYearList(
  value: unknown,
): AcademicYearRecord[] | null {
  return parseArray(value, parseAcademicYearRecord);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullablePositiveInteger(value: unknown): value is number | null {
  return value === null || isIntegerAtLeast(value, 1);
}

export interface GradeLevelRecord {
  id: number;
  name: string;
  position: number;
  is_active: boolean;
}

export function parseGradeLevelRecord(value: unknown): GradeLevelRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name, position, is_active } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(name) ||
    !isIntegerAtLeast(position, 1) ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  return { id, name, position, is_active };
}

export function parseGradeLevelList(
  value: unknown,
): GradeLevelRecord[] | null {
  return parseArray(value, parseGradeLevelRecord);
}

export interface SectionRecord {
  id: number;
  name: string;
  academic_year: AcademicYearRecord;
  grade_level: GradeLevelRecord;
}

export function parseSectionRecord(value: unknown): SectionRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name } = value;
  const academic_year = parseAcademicYearRecord(value.academic_year);
  const grade_level = parseGradeLevelRecord(value.grade_level);
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(name) ||
    !academic_year ||
    !grade_level
  ) {
    return null;
  }

  return { id, name, academic_year, grade_level };
}

export function parseSectionList(value: unknown): SectionRecord[] | null {
  return parseArray(value, parseSectionRecord);
}

export interface TeachingClassSubjectRecord {
  id: number;
  name: string;
  is_active: boolean;
}

export function parseTeachingClassSubjectRecord(
  value: unknown,
): TeachingClassSubjectRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name, is_active } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(name) ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  return { id, name, is_active };
}

export interface TeachingClassRecord {
  id: number;
  section: SectionRecord;
  subject: TeachingClassSubjectRecord;
  is_active: boolean;
}

export function parseTeachingClassRecord(
  value: unknown,
): TeachingClassRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, is_active } = value;
  const section = parseSectionRecord(value.section);
  const subject = parseTeachingClassSubjectRecord(value.subject);
  if (
    !isIntegerAtLeast(id, 1) ||
    !section ||
    !subject ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  return { id, section, subject, is_active };
}

export function parseTeachingClassList(
  value: unknown,
): TeachingClassRecord[] | null {
  return parseArray(value, parseTeachingClassRecord);
}

export type TeacherClassAssignmentRole = "PRIMARY" | "CO_TEACHER";

export type TeacherClassAssignmentStatus =
  | "UPCOMING"
  | "CURRENT"
  | "ENDED";

export interface TeacherClassAssignmentTeacherRecord {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
}

export function parseTeacherClassAssignmentTeacherRecord(
  value: unknown,
): TeacherClassAssignmentTeacherRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, username, first_name, last_name, is_active } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(username) ||
    !isString(first_name) ||
    !isString(last_name) ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  return { id, username, first_name, last_name, is_active };
}

const TEACHER_CLASS_ASSIGNMENT_ROLES = new Set<TeacherClassAssignmentRole>([
  "PRIMARY",
  "CO_TEACHER",
]);
const TEACHER_CLASS_ASSIGNMENT_STATUSES =
  new Set<TeacherClassAssignmentStatus>(["UPCOMING", "CURRENT", "ENDED"]);

function isTeacherClassAssignmentRole(
  value: unknown,
): value is TeacherClassAssignmentRole {
  return (
    typeof value === "string" &&
    TEACHER_CLASS_ASSIGNMENT_ROLES.has(value as TeacherClassAssignmentRole)
  );
}

function isTeacherClassAssignmentStatus(
  value: unknown,
): value is TeacherClassAssignmentStatus {
  return (
    typeof value === "string" &&
    TEACHER_CLASS_ASSIGNMENT_STATUSES.has(
      value as TeacherClassAssignmentStatus,
    )
  );
}

export interface TeacherClassAssignmentRecord {
  id: number;
  teaching_class: TeachingClassRecord;
  teacher: TeacherClassAssignmentTeacherRecord;
  role: TeacherClassAssignmentRole;
  start_date: string;
  end_date: string | null;
  effective_end_date: string;
  status: TeacherClassAssignmentStatus;
}

export function parseTeacherClassAssignmentRecord(
  value: unknown,
): TeacherClassAssignmentRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, role, start_date, end_date, effective_end_date, status } = value;
  const teaching_class = parseTeachingClassRecord(value.teaching_class);
  const teacher = parseTeacherClassAssignmentTeacherRecord(value.teacher);
  if (
    !isIntegerAtLeast(id, 1) ||
    !teaching_class ||
    !teacher ||
    !isTeacherClassAssignmentRole(role) ||
    !isDateOnlyString(start_date) ||
    (end_date !== null && !isDateOnlyString(end_date)) ||
    !isDateOnlyString(effective_end_date) ||
    !isTeacherClassAssignmentStatus(status)
  ) {
    return null;
  }

  return {
    id,
    teaching_class,
    teacher,
    role,
    start_date,
    end_date,
    effective_end_date,
    status,
  };
}

export function parseTeacherClassAssignmentList(
  value: unknown,
): TeacherClassAssignmentRecord[] | null {
  return parseArray(value, parseTeacherClassAssignmentRecord);
}

export type StudentEnrollmentStatus = "UPCOMING" | "CURRENT" | "ENDED";

export interface StudentEnrollmentStudentRecord {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
}

export function parseStudentEnrollmentStudentRecord(
  value: unknown,
): StudentEnrollmentStudentRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, username, first_name, last_name, is_active } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(username) ||
    !isString(first_name) ||
    !isString(last_name) ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  return { id, username, first_name, last_name, is_active };
}

const STUDENT_ENROLLMENT_STATUSES = new Set<StudentEnrollmentStatus>([
  "UPCOMING",
  "CURRENT",
  "ENDED",
]);

function isStudentEnrollmentStatus(
  value: unknown,
): value is StudentEnrollmentStatus {
  return (
    typeof value === "string" &&
    STUDENT_ENROLLMENT_STATUSES.has(value as StudentEnrollmentStatus)
  );
}

export interface StudentEnrollmentRecord {
  id: number;
  student: StudentEnrollmentStudentRecord;
  section: SectionRecord;
  start_date: string;
  end_date: string | null;
  effective_end_date: string;
  status: StudentEnrollmentStatus;
}

export function parseStudentEnrollmentRecord(
  value: unknown,
): StudentEnrollmentRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, start_date, end_date, effective_end_date, status } = value;
  const student = parseStudentEnrollmentStudentRecord(value.student);
  const section = parseSectionRecord(value.section);
  if (
    !isIntegerAtLeast(id, 1) ||
    !student ||
    !section ||
    !isDateOnlyString(start_date) ||
    (end_date !== null && !isDateOnlyString(end_date)) ||
    !isDateOnlyString(effective_end_date) ||
    !isStudentEnrollmentStatus(status)
  ) {
    return null;
  }

  return {
    id,
    student,
    section,
    start_date,
    end_date,
    effective_end_date,
    status,
  };
}

export function parseStudentEnrollmentList(
  value: unknown,
): StudentEnrollmentRecord[] | null {
  return parseArray(value, parseStudentEnrollmentRecord);
}

export interface SubjectRecord {
  id: number;
  name: string;
  parent_subject: number | null;
  parent_subject_name: string | null;
  is_active: boolean;
}

export function parseSubjectRecord(value: unknown): SubjectRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name, parent_subject, parent_subject_name, is_active } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(name) ||
    !isNullablePositiveInteger(parent_subject) ||
    !isNullableString(parent_subject_name) ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  return { id, name, parent_subject, parent_subject_name, is_active };
}

export function parseSubjectList(value: unknown): SubjectRecord[] | null {
  return parseArray(value, parseSubjectRecord);
}

export interface CurriculumFrameworkRecord {
  id: number;
  code: string;
  name: string;
  is_active: boolean;
  version?: string;
  effective_from?: string | null;
}

export function parseCurriculumFrameworkRecord(
  value: unknown,
): CurriculumFrameworkRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, code, name, is_active } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(code) ||
    !isString(name) ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  // Accept the old response during backend/frontend rolling deployment.
  if ((value.version !== undefined && (typeof value.version !== "string" || value.version.length > 50))
    || (value.effective_from !== undefined && value.effective_from !== null && !isDateOnlyString(value.effective_from))) return null;
  return { id, code, name, is_active,
    ...(value.version !== undefined ? { version: value.version as string } : {}),
    ...(value.effective_from !== undefined ? { effective_from: value.effective_from as string | null } : {}),
  };
}

export function parseCurriculumFrameworkList(
  value: unknown,
): CurriculumFrameworkRecord[] | null {
  return parseArray(value, parseCurriculumFrameworkRecord);
}

export interface CurriculumFrameworkRef {
  id: number;
  code: string;
  name: string;
}

function parseCurriculumFrameworkRef(
  value: unknown,
): CurriculumFrameworkRef | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, code, name } = value;
  if (!isIntegerAtLeast(id, 1) || !isString(code) || !isString(name)) {
    return null;
  }

  return { id, code, name };
}

export interface SubjectRef {
  id: number;
  name: string;
}

function parseSubjectRef(value: unknown): SubjectRef | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name } = value;
  if (!isIntegerAtLeast(id, 1) || !isString(name)) {
    return null;
  }

  return { id, name };
}

export interface GradeLevelRef {
  id: number;
  name: string;
  position: number;
}

function parseGradeLevelRef(value: unknown): GradeLevelRef | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name, position } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(name) ||
    !isIntegerAtLeast(position, 1)
  ) {
    return null;
  }

  return { id, name, position };
}

export interface CurriculumSubjectRecord {
  id: number;
  framework: CurriculumFrameworkRef;
  subject: SubjectRef;
  grade_level: GradeLevelRef;
  course_type: string | null;
  track: string | null;
  cluster: string;
  is_active: boolean;
}

export function parseCurriculumSubjectRecord(
  value: unknown,
): CurriculumSubjectRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, course_type, track, cluster, is_active } = value;
  const framework = parseCurriculumFrameworkRef(value.framework);
  const subject = parseSubjectRef(value.subject);
  const grade_level = parseGradeLevelRef(value.grade_level);
  if (
    !isIntegerAtLeast(id, 1) ||
    !framework ||
    !subject ||
    !grade_level ||
    !isNullableString(course_type) ||
    !isNullableString(track) ||
    !isString(cluster) ||
    !isBoolean(is_active)
  ) {
    return null;
  }

  return {
    id,
    framework,
    subject,
    grade_level,
    course_type,
    track,
    cluster,
    is_active,
  };
}

export function parseCurriculumSubjectList(
  value: unknown,
): CurriculumSubjectRecord[] | null {
  return parseArray(value, parseCurriculumSubjectRecord);
}

export interface SkillConfigRecord {
  id: number;
  name: string;
  is_active: boolean;
  curriculum_subjects: CurriculumSubjectRecord[];
}

export function parseSkillConfigRecord(
  value: unknown,
): SkillConfigRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, name, is_active } = value;
  const curriculum_subjects = parseCurriculumSubjectList(
    value.curriculum_subjects,
  );
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(name) ||
    !isBoolean(is_active) ||
    !curriculum_subjects
  ) {
    return null;
  }

  return { id, name, is_active, curriculum_subjects };
}

export function parseSkillConfigList(
  value: unknown,
): SkillConfigRecord[] | null {
  return parseArray(value, parseSkillConfigRecord);
}

export interface GradeLevelCreateInput {
  name: string;
  position: number;
  is_active: boolean;
}

export type GradeLevelPatchInput = Partial<GradeLevelCreateInput>;

export type GradeLevelField = keyof GradeLevelCreateInput;

export interface AcademicYearCreateInput {
  name: string;
  starts_on: string;
  ends_on: string;
}

export type AcademicYearPatchInput = Partial<AcademicYearCreateInput>;

export type AcademicYearField = keyof AcademicYearCreateInput;

export interface SectionCreateInput {
  name: string;
  academic_year: number;
  grade_level: number;
}

export type SectionPatchInput = Partial<SectionCreateInput>;

export type SectionField = keyof SectionCreateInput;

export interface TeachingClassCreateInput {
  section: number;
  subject: number;
  is_active: boolean;
}

export type TeachingClassPatchInput = Partial<TeachingClassCreateInput>;

export type TeachingClassField = keyof TeachingClassCreateInput;

export interface TeacherClassAssignmentCreateInput {
  teaching_class: number;
  teacher: number;
  role: TeacherClassAssignmentRole;
  start_date: string;
  end_date: string | null;
}

export type TeacherClassAssignmentPatchInput =
  Partial<TeacherClassAssignmentCreateInput>;

export type TeacherClassAssignmentField =
  keyof TeacherClassAssignmentCreateInput;

export interface StudentEnrollmentCreateInput {
  student: number;
  section: number;
  start_date: string;
  end_date: string | null;
}

export type StudentEnrollmentPatchInput =
  Partial<StudentEnrollmentCreateInput>;

export type StudentEnrollmentField = keyof StudentEnrollmentCreateInput;

export interface CurriculumFrameworkCreateInput {
  code: string;
  name: string;
  is_active: boolean;
  version?: string;
  effective_from?: string | null;
}

export type CurriculumFrameworkPatchInput =
  Partial<CurriculumFrameworkCreateInput>;

export type CurriculumFrameworkField = keyof CurriculumFrameworkCreateInput;

export interface SubjectCreateInput {
  name: string;
  parent_subject: number | null;
  is_active: boolean;
}

export type SubjectPatchInput = Partial<SubjectCreateInput>;

export type SubjectField = keyof SubjectCreateInput;

export interface CurriculumSubjectCreateInput {
  framework: number;
  subject: number;
  grade_level: number;
  course_type: string | null;
  track: string | null;
  cluster: string;
  is_active: boolean;
}

export type CurriculumSubjectPatchInput = Partial<CurriculumSubjectCreateInput>;

export type CurriculumSubjectField = keyof CurriculumSubjectCreateInput;

export interface SkillConfigCreateInput {
  name: string;
  is_active?: boolean;
  curriculum_subjects?: number[];
}

export type SkillConfigPatchInput = Partial<SkillConfigCreateInput>;

export type SkillConfigField = keyof SkillConfigCreateInput;

export type CurriculumDeletionResourceType =
  | "grade_level"
  | "curriculum_framework"
  | "subject"
  | "curriculum_subject"
  | "skill";

const CURRICULUM_DELETION_RESOURCE_TYPES = new Set<CurriculumDeletionResourceType>(
  [
    "grade_level",
    "curriculum_framework",
    "subject",
    "curriculum_subject",
    "skill",
  ],
);

function isCurriculumDeletionResourceType(
  value: unknown,
): value is CurriculumDeletionResourceType {
  return (
    typeof value === "string" &&
    CURRICULUM_DELETION_RESOURCE_TYPES.has(
      value as CurriculumDeletionResourceType,
    )
  );
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export interface CurriculumDeletionDependency {
  code: string;
  label: string;
  count: number;
}

function parseCurriculumDeletionDependency(
  value: unknown,
): CurriculumDeletionDependency | null {
  if (!isRecord(value)) {
    return null;
  }

  const { code, label, count } = value;
  if (!isString(code) || !isString(label) || !isNonNegativeInteger(count)) {
    return null;
  }

  return { code, label, count };
}

export interface CurriculumDeletionPreview {
  resource_type: CurriculumDeletionResourceType;
  resource_id: number;
  is_active: boolean;
  requires_deactivation: boolean;
  has_blockers: boolean;
  blocker_count: number;
  can_delete: boolean;
  dependencies: CurriculumDeletionDependency[];
}

/**
 * Validates the backend's deletion-preview payload at runtime rather than
 * casting it. `can_delete`/`has_blockers` are taken as given from the
 * backend — the server re-checks state at delete-time regardless, so the
 * frontend never needs to (and must not) recompute them as a substitute for
 * backend authority.
 */
export function parseCurriculumDeletionPreview(
  value: unknown,
): CurriculumDeletionPreview | null {
  if (!isRecord(value)) {
    return null;
  }

  const {
    resource_type,
    resource_id,
    is_active,
    requires_deactivation,
    has_blockers,
    blocker_count,
    can_delete,
    dependencies,
  } = value;

  if (
    !isCurriculumDeletionResourceType(resource_type) ||
    !isIntegerAtLeast(resource_id, 1) ||
    !isBoolean(is_active) ||
    !isBoolean(requires_deactivation) ||
    !isBoolean(has_blockers) ||
    !isNonNegativeInteger(blocker_count) ||
    !isBoolean(can_delete)
  ) {
    return null;
  }

  const parsedDependencies = parseArray(
    dependencies,
    parseCurriculumDeletionDependency,
  );
  if (!parsedDependencies) {
    return null;
  }

  return {
    resource_type,
    resource_id,
    is_active,
    requires_deactivation,
    has_blockers,
    blocker_count,
    can_delete,
    dependencies: parsedDependencies,
  };
}

export type CurriculumDeletionConflictCode =
  | "active_record"
  | "has_dependencies"
  | "deletion_conflict";

const CURRICULUM_DELETION_CONFLICT_CODES =
  new Set<CurriculumDeletionConflictCode>([
    "active_record",
    "has_dependencies",
    "deletion_conflict",
  ]);

function isCurriculumDeletionConflictCode(
  value: unknown,
): value is CurriculumDeletionConflictCode {
  return (
    typeof value === "string" &&
    CURRICULUM_DELETION_CONFLICT_CODES.has(
      value as CurriculumDeletionConflictCode,
    )
  );
}

export interface CurriculumDeletionError {
  status: number;
  code: CurriculumDeletionConflictCode | null;
  detail: string;
  blocker_count: number | null;
  dependencies: CurriculumDeletionDependency[];
}

/**
 * Deletion failures use a distinct `{ code, detail, blocker_count,
 * dependencies }` shape rather than the field-keyed/`non_field_errors`
 * mutation-error contract, so this is intentionally not routed through
 * parseMutationErrors — that parser has no concept of `code`/`blocker_count`
 * and would silently drop them.
 */
export function parseCurriculumDeletionError(
  value: unknown,
  status: number,
  fallbackMessage: string,
): CurriculumDeletionError {
  if (!isRecord(value)) {
    return {
      status,
      code: null,
      detail: fallbackMessage,
      blocker_count: null,
      dependencies: [],
    };
  }

  const detail = firstSafeErrorMessage(value.detail) ?? fallbackMessage;
  const code = isCurriculumDeletionConflictCode(value.code)
    ? value.code
    : null;
  const blocker_count = isNonNegativeInteger(value.blocker_count)
    ? value.blocker_count
    : null;
  const dependencies =
    parseArray(value.dependencies, parseCurriculumDeletionDependency) ?? [];

  return { status, code, detail, blocker_count, dependencies };
}

export interface MutationErrorResult<TField extends string> {
  fieldErrors: Partial<Record<TField, string>>;
  nonFieldError: string | null;
}

function firstSafeErrorMessage(value: unknown): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === "string" &&
    candidate.length > 0 &&
    candidate.length <= 300
    ? candidate
    : null;
}

/**
 * Parses a Django/DRF-shaped mutation error payload: field-keyed message
 * arrays, `non_field_errors`, or a `{ detail: string }` envelope. Anything
 * else — malformed JSON, an unexpected shape, or a payload with nothing
 * recognizable — falls back to `fallbackMessage` rather than inventing or
 * guessing at backend intent.
 */
export function parseMutationErrors<TField extends string>(
  value: unknown,
  allowedFields: ReadonlySet<TField>,
  fallbackMessage: string,
): MutationErrorResult<TField> {
  if (isRecord(value)) {
    const detail = firstSafeErrorMessage(value.detail);
    if (detail) {
      return { fieldErrors: {}, nonFieldError: detail };
    }

    const fieldErrors: Partial<Record<TField, string>> = {};
    let nonFieldError: string | null = null;
    let recognizedAny = false;

    for (const [field, messages] of Object.entries(value)) {
      const message = firstSafeErrorMessage(messages);
      if (!message) {
        continue;
      }
      recognizedAny = true;
      if (field === "non_field_errors") {
        nonFieldError = message;
      } else if (allowedFields.has(field as TField)) {
        fieldErrors[field as TField] = message;
      }
    }

    if (recognizedAny) {
      return { fieldErrors, nonFieldError };
    }
  }

  return { fieldErrors: {}, nonFieldError: fallbackMessage };
}
