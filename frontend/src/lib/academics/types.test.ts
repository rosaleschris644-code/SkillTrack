import { describe, expect, it } from "vitest";

import {
  parseAdminDashboardSummary,
  parseCurriculumDeletionError,
  parseCurriculumDeletionPreview,
  parseCurriculumFrameworkList,
  parseCurriculumFrameworkRecord,
  parseCurriculumSubjectList,
  parseCurriculumSubjectRecord,
  parseGradeLevelList,
  parseGradeLevelRecord,
  parseMutationErrors,
  parseSubjectList,
  parseSubjectRecord,
  type AdminDashboardSummary,
  type GradeLevelField,
} from "@/lib/academics/types";

const ADMIN_DASHBOARD_SUMMARY: AdminDashboardSummary = {
  active_academic_year: {
    id: 8,
    name: "2026-2027",
    starts_on: "2026-06-01",
    ends_on: "2027-03-31",
    state: "CURRENT",
  },
  operational_reference_date: "2026-10-12",
  school_setup: {
    sections_total: 6,
    sections_without_active_classes: 1,
    active_teaching_classes_total: 5,
    active_teaching_classes_without_primary_teacher: 2,
    active_students_total: 42,
    active_students_without_relevant_enrollment: 3,
  },
  curriculum: {
    effective_active_offerings_total: 12,
    effective_active_offerings_without_active_skills: 2,
    active_year_grade_levels_without_offerings: 1,
  },
  accounts: {
    managed_accounts_awaiting_setup: 4,
  },
};

describe("parseAdminDashboardSummary", () => {
  it("accepts and normalizes the exact CURRENT contract", () => {
    expect(parseAdminDashboardSummary(ADMIN_DASHBOARD_SUMMARY)).toEqual(
      ADMIN_DASHBOARD_SUMMARY,
    );
  });

  it("accepts zero counts without treating them as missing", () => {
    const value = structuredClone(ADMIN_DASHBOARD_SUMMARY);
    for (const key of Object.keys(value.school_setup) as Array<
      keyof typeof value.school_setup
    >) {
      value.school_setup[key] = 0;
    }
    for (const key of Object.keys(value.curriculum) as Array<
      keyof typeof value.curriculum
    >) {
      value.curriculum[key] = 0;
    }
    value.accounts.managed_accounts_awaiting_setup = 0;

    expect(parseAdminDashboardSummary(value)).toEqual(value);
  });

  it("accepts valid UPCOMING, ENDED, and missing-year states", () => {
    const upcoming = structuredClone(ADMIN_DASHBOARD_SUMMARY);
    const upcomingYear = upcoming.active_academic_year;
    if (!upcomingYear) {
      throw new Error("The valid fixture must include an academic year.");
    }
    upcomingYear.state = "UPCOMING";
    upcoming.operational_reference_date = upcomingYear.starts_on;
    expect(parseAdminDashboardSummary(upcoming)).toEqual(upcoming);

    for (const year of [
      { ...structuredClone(ADMIN_DASHBOARD_SUMMARY), operational_reference_date: null },
      { ...structuredClone(ADMIN_DASHBOARD_SUMMARY), active_academic_year: null, operational_reference_date: null },
    ]) {
      if (year.active_academic_year) {
        year.active_academic_year.state = "ENDED";
      }
      year.school_setup.sections_total = null;
      year.school_setup.sections_without_active_classes = null;
      year.school_setup.active_teaching_classes_total = null;
      year.school_setup.active_teaching_classes_without_primary_teacher = null;
      year.school_setup.active_students_without_relevant_enrollment = null;
      year.curriculum.active_year_grade_levels_without_offerings = null;
      expect(parseAdminDashboardSummary(year)).toEqual(year);
    }
  });

  it("rejects missing, extra, and array shapes at every contract boundary", () => {
    const missingTopLevel: Partial<AdminDashboardSummary> = structuredClone(
      ADMIN_DASHBOARD_SUMMARY,
    );
    delete missingTopLevel.accounts;
    expect(parseAdminDashboardSummary(missingTopLevel)).toBeNull();
    expect(
      parseAdminDashboardSummary({ ...ADMIN_DASHBOARD_SUMMARY, extra: true }),
    ).toBeNull();
    expect(parseAdminDashboardSummary([])).toBeNull();
    expect(
      parseAdminDashboardSummary({
        ...ADMIN_DASHBOARD_SUMMARY,
        school_setup: {
          ...ADMIN_DASHBOARD_SUMMARY.school_setup,
          internal: 1,
        },
      }),
    ).toBeNull();
    expect(
      parseAdminDashboardSummary({
        ...ADMIN_DASHBOARD_SUMMARY,
        active_academic_year: {
          ...ADMIN_DASHBOARD_SUMMARY.active_academic_year,
          internal: true,
        },
      }),
    ).toBeNull();
  });

  it("rejects unsafe, fractional, negative, and wrong-typed numeric values", () => {
    for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "8"]) {
      expect(
        parseAdminDashboardSummary({
          ...ADMIN_DASHBOARD_SUMMARY,
          active_academic_year: {
            ...ADMIN_DASHBOARD_SUMMARY.active_academic_year,
            id,
          },
        }),
      ).toBeNull();
    }

    const countFields: Array<
      ["school_setup" | "curriculum" | "accounts", string]
    > = [
      ["school_setup", "sections_total"],
      ["school_setup", "sections_without_active_classes"],
      ["school_setup", "active_teaching_classes_total"],
      ["school_setup", "active_teaching_classes_without_primary_teacher"],
      ["school_setup", "active_students_total"],
      ["school_setup", "active_students_without_relevant_enrollment"],
      ["curriculum", "effective_active_offerings_total"],
      ["curriculum", "effective_active_offerings_without_active_skills"],
      ["curriculum", "active_year_grade_levels_without_offerings"],
      ["accounts", "managed_accounts_awaiting_setup"],
    ];
    for (const [group, field] of countFields) {
      const value = structuredClone(ADMIN_DASHBOARD_SUMMARY);
      const record = value[group] as unknown as Record<string, unknown>;
      record[field] = Number.MAX_SAFE_INTEGER + 1;
      expect(parseAdminDashboardSummary(value)).toBeNull();
    }

    for (const count of [-1, 1.5, "1", null]) {
      expect(
        parseAdminDashboardSummary({
          ...ADMIN_DASHBOARD_SUMMARY,
          school_setup: {
            ...ADMIN_DASHBOARD_SUMMARY.school_setup,
            active_students_total: count,
          },
        }),
      ).toBeNull();
    }
  });

  it("rejects impossible dates, invalid ranges, states, and reference dates", () => {
    for (const active_academic_year of [
      { ...ADMIN_DASHBOARD_SUMMARY.active_academic_year, starts_on: "2026-02-30" },
      { ...ADMIN_DASHBOARD_SUMMARY.active_academic_year, starts_on: "0000-01-01" },
      { ...ADMIN_DASHBOARD_SUMMARY.active_academic_year, ends_on: "2026-06-01" },
      { ...ADMIN_DASHBOARD_SUMMARY.active_academic_year, state: "ACTIVE" },
    ]) {
      expect(
        parseAdminDashboardSummary({
          ...ADMIN_DASHBOARD_SUMMARY,
          active_academic_year,
        }),
      ).toBeNull();
    }
    expect(
      parseAdminDashboardSummary({
        ...ADMIN_DASHBOARD_SUMMARY,
        operational_reference_date: "2027-04-01",
      }),
    ).toBeNull();
  });

  it("enforces state-specific reference dates and nullable year counts", () => {
    const upcoming = structuredClone(ADMIN_DASHBOARD_SUMMARY);
    if (!upcoming.active_academic_year) {
      throw new Error("The valid fixture must include an academic year.");
    }
    upcoming.active_academic_year.state = "UPCOMING";
    expect(parseAdminDashboardSummary(upcoming)).toBeNull();

    const ended = structuredClone(ADMIN_DASHBOARD_SUMMARY);
    if (!ended.active_academic_year) {
      throw new Error("The valid fixture must include an academic year.");
    }
    ended.active_academic_year.state = "ENDED";
    expect(parseAdminDashboardSummary(ended)).toBeNull();

    const missingCount = structuredClone(ADMIN_DASHBOARD_SUMMARY);
    missingCount.school_setup.sections_total = null;
    expect(parseAdminDashboardSummary(missingCount)).toBeNull();

    const noYearWithCounts = {
      ...structuredClone(ADMIN_DASHBOARD_SUMMARY),
      active_academic_year: null,
      operational_reference_date: null,
    };
    expect(parseAdminDashboardSummary(noYearWithCounts)).toBeNull();
  });

  it("rejects aggregate counts that exceed their totals", () => {
    expect(
      parseAdminDashboardSummary({
        ...ADMIN_DASHBOARD_SUMMARY,
        school_setup: {
          ...ADMIN_DASHBOARD_SUMMARY.school_setup,
          sections_without_active_classes: 7,
        },
      }),
    ).toBeNull();
    expect(
      parseAdminDashboardSummary({
        ...ADMIN_DASHBOARD_SUMMARY,
        school_setup: {
          ...ADMIN_DASHBOARD_SUMMARY.school_setup,
          active_teaching_classes_without_primary_teacher: 6,
        },
      }),
    ).toBeNull();
    expect(
      parseAdminDashboardSummary({
        ...ADMIN_DASHBOARD_SUMMARY,
        school_setup: {
          ...ADMIN_DASHBOARD_SUMMARY.school_setup,
          active_students_without_relevant_enrollment: 43,
        },
      }),
    ).toBeNull();
    expect(
      parseAdminDashboardSummary({
        ...ADMIN_DASHBOARD_SUMMARY,
        curriculum: {
          ...ADMIN_DASHBOARD_SUMMARY.curriculum,
          effective_active_offerings_without_active_skills: 13,
        },
      }),
    ).toBeNull();
  });
});

describe("parseGradeLevelRecord", () => {
  it("accepts a valid committed record", () => {
    expect(
      parseGradeLevelRecord({ id: 1, name: "Level A", position: 1, is_active: true }),
    ).toEqual({ id: 1, name: "Level A", position: 1, is_active: true });
  });

  it("rejects a record missing a required field", () => {
    expect(parseGradeLevelRecord({ id: 1, name: "Level A", position: 1 })).toBeNull();
  });

  it("rejects a record with a wrong-typed field", () => {
    expect(
      parseGradeLevelRecord({ id: "1", name: "Level A", position: 1, is_active: true }),
    ).toBeNull();
    expect(
      parseGradeLevelRecord({ id: 1, name: "Level A", position: "1", is_active: true }),
    ).toBeNull();
    expect(
      parseGradeLevelRecord({ id: 1, name: "Level A", position: 1, is_active: "true" }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseGradeLevelRecord(null)).toBeNull();
    expect(parseGradeLevelRecord(undefined)).toBeNull();
    expect(parseGradeLevelRecord("not-a-record")).toBeNull();
    expect(parseGradeLevelRecord([1, 2, 3])).toBeNull();
    expect(parseGradeLevelRecord(42)).toBeNull();
  });
});

describe("parseGradeLevelList", () => {
  it("accepts a list of valid records", () => {
    const list = parseGradeLevelList([
      { id: 1, name: "Level A", position: 1, is_active: true },
      { id: 2, name: "Level B", position: 2, is_active: false },
    ]);
    expect(list).toHaveLength(2);
  });

  it("rejects the whole list if any item is malformed", () => {
    expect(
      parseGradeLevelList([
        { id: 1, name: "Level A", position: 1, is_active: true },
        { id: 2, name: "Level B", position: 2 },
      ]),
    ).toBeNull();
  });

  it("rejects a non-array value", () => {
    expect(parseGradeLevelList({ id: 1 })).toBeNull();
  });
});

describe("parseSubjectRecord", () => {
  it("accepts a root subject with nullable fields set to null", () => {
    expect(
      parseSubjectRecord({
        id: 1,
        name: "Subject One",
        parent_subject: null,
        parent_subject_name: null,
        is_active: true,
      }),
    ).toEqual({
      id: 1,
      name: "Subject One",
      parent_subject: null,
      parent_subject_name: null,
      is_active: true,
    });
  });

  it("accepts a component subject with a resolved parent", () => {
    expect(
      parseSubjectRecord({
        id: 2,
        name: "Subject Two",
        parent_subject: 1,
        parent_subject_name: "Subject One",
        is_active: true,
      }),
    ).toEqual({
      id: 2,
      name: "Subject Two",
      parent_subject: 1,
      parent_subject_name: "Subject One",
      is_active: true,
    });
  });

  it("rejects a non-nullable-conforming parent_subject", () => {
    expect(
      parseSubjectRecord({
        id: 2,
        name: "Subject Two",
        parent_subject: "1",
        parent_subject_name: "Subject One",
        is_active: true,
      }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseSubjectRecord(null)).toBeNull();
    expect(parseSubjectRecord([])).toBeNull();
    expect(parseSubjectRecord("subject")).toBeNull();
  });
});

describe("parseSubjectList", () => {
  it("accepts a mixed list of root and component subjects", () => {
    expect(
      parseSubjectList([
        {
          id: 1,
          name: "Subject One",
          parent_subject: null,
          parent_subject_name: null,
          is_active: true,
        },
        {
          id: 2,
          name: "Subject Two",
          parent_subject: 1,
          parent_subject_name: "Subject One",
          is_active: false,
        },
      ]),
    ).toHaveLength(2);
  });
});

describe("parseCurriculumFrameworkRecord", () => {
  it("preserves optional version/effectivity and rejects malformed metadata", () => {
    const base = { id: 1, code: "V24", name: "Curriculum", is_active: true };
    expect(parseCurriculumFrameworkRecord({ ...base, version: "2024", effective_from: "2024-06-01" }))
      .toEqual({ ...base, version: "2024", effective_from: "2024-06-01" });
    expect(parseCurriculumFrameworkRecord({ ...base, version: "", effective_from: null })).not.toBeNull();
    expect(parseCurriculumFrameworkRecord({ ...base, version: 2024 })).toBeNull();
    expect(parseCurriculumFrameworkRecord({ ...base, effective_from: "invalid" })).toBeNull();
  });
  it("accepts a valid record", () => {
    expect(
      parseCurriculumFrameworkRecord({
        id: 1,
        code: "FW-A",
        name: "Framework Alpha",
        is_active: true,
      }),
    ).toEqual({ id: 1, code: "FW-A", name: "Framework Alpha", is_active: true });
  });

  it("rejects a record missing code", () => {
    expect(
      parseCurriculumFrameworkRecord({ id: 1, name: "Framework Alpha", is_active: true }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseCurriculumFrameworkRecord(true)).toBeNull();
    expect(parseCurriculumFrameworkRecord(["FW-A"])).toBeNull();
  });
});

describe("parseCurriculumFrameworkList", () => {
  it("rejects the whole list if any item is malformed", () => {
    expect(
      parseCurriculumFrameworkList([
        { id: 1, code: "FW-A", name: "Framework Alpha", is_active: true },
        { id: 2, code: "FW-B", is_active: true },
      ]),
    ).toBeNull();
  });
});

const VALID_CURRICULUM_SUBJECT = {
  id: 1,
  framework: { id: 10, code: "FW-A", name: "Framework Alpha" },
  subject: { id: 20, name: "Subject One" },
  grade_level: { id: 30, name: "Level A", position: 9 },
  course_type: "CORE",
  track: "ACADEMIC",
  cluster: "Cluster One",
  is_active: true,
};

describe("parseCurriculumSubjectRecord", () => {
  it("accepts a valid committed record with nested references", () => {
    expect(parseCurriculumSubjectRecord(VALID_CURRICULUM_SUBJECT)).toEqual(
      VALID_CURRICULUM_SUBJECT,
    );
  });

  it("accepts nullable course_type and track exactly where approved", () => {
    const record = {
      ...VALID_CURRICULUM_SUBJECT,
      course_type: null,
      track: null,
    };
    expect(parseCurriculumSubjectRecord(record)).toEqual(record);
  });

  it("rejects a record with a malformed nested framework", () => {
    expect(
      parseCurriculumSubjectRecord({
        ...VALID_CURRICULUM_SUBJECT,
        framework: { id: 10, code: "FW-A" },
      }),
    ).toBeNull();
  });

  it("rejects a record with a malformed nested subject", () => {
    expect(
      parseCurriculumSubjectRecord({
        ...VALID_CURRICULUM_SUBJECT,
        subject: { name: "Subject One" },
      }),
    ).toBeNull();
  });

  it("rejects a record with a malformed nested grade_level", () => {
    expect(
      parseCurriculumSubjectRecord({
        ...VALID_CURRICULUM_SUBJECT,
        grade_level: { id: 30, name: "Level A" },
      }),
    ).toBeNull();
  });

  it("rejects a non-nullable-conforming course_type", () => {
    expect(
      parseCurriculumSubjectRecord({ ...VALID_CURRICULUM_SUBJECT, course_type: 1 }),
    ).toBeNull();
  });

  it("rejects a non-string cluster (cluster is never null, only possibly blank)", () => {
    expect(
      parseCurriculumSubjectRecord({ ...VALID_CURRICULUM_SUBJECT, cluster: null }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseCurriculumSubjectRecord(null)).toBeNull();
    expect(parseCurriculumSubjectRecord("record")).toBeNull();
    expect(parseCurriculumSubjectRecord([VALID_CURRICULUM_SUBJECT])).toBeNull();
  });
});

describe("parseCurriculumSubjectList", () => {
  it("accepts a list of valid records", () => {
    expect(
      parseCurriculumSubjectList([VALID_CURRICULUM_SUBJECT]),
    ).toEqual([VALID_CURRICULUM_SUBJECT]);
  });

  it("rejects the whole list if any item is malformed", () => {
    expect(
      parseCurriculumSubjectList([
        VALID_CURRICULUM_SUBJECT,
        { ...VALID_CURRICULUM_SUBJECT, id: "not-a-number" },
      ]),
    ).toBeNull();
  });
});

const GRADE_LEVEL_FIELDS = new Set<GradeLevelField>([
  "name",
  "position",
  "is_active",
]);
const FALLBACK = "We could not save the grade level. Please try again.";

describe("parseMutationErrors", () => {
  it("parses a valid field-error payload", () => {
    expect(
      parseMutationErrors(
        { name: ["A grade level with this name already exists."] },
        GRADE_LEVEL_FIELDS,
        FALLBACK,
      ),
    ).toEqual({
      fieldErrors: {
        name: "A grade level with this name already exists.",
      },
      nonFieldError: null,
    });
  });

  it("parses multiple field errors in one payload", () => {
    expect(
      parseMutationErrors(
        {
          name: ["Enter a grade level name."],
          position: ["This field must be a positive integer."],
        },
        GRADE_LEVEL_FIELDS,
        FALLBACK,
      ),
    ).toEqual({
      fieldErrors: {
        name: "Enter a grade level name.",
        position: "This field must be a positive integer.",
      },
      nonFieldError: null,
    });
  });

  it("parses a valid non_field_errors payload", () => {
    expect(
      parseMutationErrors(
        { non_field_errors: ["This grade level configuration is invalid."] },
        GRADE_LEVEL_FIELDS,
        FALLBACK,
      ),
    ).toEqual({
      fieldErrors: {},
      nonFieldError: "This grade level configuration is invalid.",
    });
  });

  it("parses a detail-string error payload", () => {
    expect(
      parseMutationErrors(
        { detail: "Authentication required." },
        GRADE_LEVEL_FIELDS,
        FALLBACK,
      ),
    ).toEqual({ fieldErrors: {}, nonFieldError: "Authentication required." });
  });

  it("falls back to the generic message for a malformed payload", () => {
    expect(parseMutationErrors(null, GRADE_LEVEL_FIELDS, FALLBACK)).toEqual({
      fieldErrors: {},
      nonFieldError: FALLBACK,
    });
    expect(parseMutationErrors("oops", GRADE_LEVEL_FIELDS, FALLBACK)).toEqual({
      fieldErrors: {},
      nonFieldError: FALLBACK,
    });
    expect(parseMutationErrors([], GRADE_LEVEL_FIELDS, FALLBACK)).toEqual({
      fieldErrors: {},
      nonFieldError: FALLBACK,
    });
    expect(parseMutationErrors({}, GRADE_LEVEL_FIELDS, FALLBACK)).toEqual({
      fieldErrors: {},
      nonFieldError: FALLBACK,
    });
  });

  it("silently drops a field that is not in the allow-list", () => {
    expect(
      parseMutationErrors(
        { parent_subject: ["Unexpected field."] },
        GRADE_LEVEL_FIELDS,
        FALLBACK,
      ),
    ).toEqual({ fieldErrors: {}, nonFieldError: null });
  });

  it("ignores an unsafe message shape (e.g. non-string, over-length)", () => {
    expect(
      parseMutationErrors(
        { name: [12345] },
        GRADE_LEVEL_FIELDS,
        FALLBACK,
      ),
    ).toEqual({ fieldErrors: {}, nonFieldError: FALLBACK });

    expect(
      parseMutationErrors(
        { name: "x".repeat(301) },
        GRADE_LEVEL_FIELDS,
        FALLBACK,
      ),
    ).toEqual({ fieldErrors: {}, nonFieldError: FALLBACK });
  });

  it("accepts a bare string message (not wrapped in an array) for a field", () => {
    expect(
      parseMutationErrors(
        { name: "Enter a grade level name." },
        GRADE_LEVEL_FIELDS,
        FALLBACK,
      ),
    ).toEqual({
      fieldErrors: { name: "Enter a grade level name." },
      nonFieldError: null,
    });
  });
});

const VALID_DELETION_PREVIEW = {
  resource_type: "grade_level",
  resource_id: 1,
  is_active: false,
  requires_deactivation: false,
  has_blockers: false,
  blocker_count: 0,
  can_delete: true,
  dependencies: [],
};

describe("parseCurriculumDeletionPreview", () => {
  it("accepts a valid deletable preview with zero dependencies", () => {
    expect(parseCurriculumDeletionPreview(VALID_DELETION_PREVIEW)).toEqual(
      VALID_DELETION_PREVIEW,
    );
  });

  it.each([
    "grade_level",
    "curriculum_framework",
    "subject",
    "curriculum_subject",
  ])("accepts each valid resource_type: %s", (resource_type) => {
    const preview = { ...VALID_DELETION_PREVIEW, resource_type };
    expect(parseCurriculumDeletionPreview(preview)).toEqual(preview);
  });

  it("accepts a blocked preview with multiple dependencies", () => {
    const preview = {
      ...VALID_DELETION_PREVIEW,
      is_active: false,
      has_blockers: true,
      blocker_count: 3,
      can_delete: false,
      dependencies: [
        { code: "curriculum_subject_offerings", label: "Curriculum offerings", count: 2 },
        { code: "sections", label: "Sections", count: 1 },
      ],
    };
    expect(parseCurriculumDeletionPreview(preview)).toEqual(preview);
  });

  it("rejects a malformed resource_type", () => {
    expect(
      parseCurriculumDeletionPreview({
        ...VALID_DELETION_PREVIEW,
        resource_type: "assessment",
      }),
    ).toBeNull();
  });

  it("rejects a non-positive resource_id", () => {
    expect(
      parseCurriculumDeletionPreview({ ...VALID_DELETION_PREVIEW, resource_id: 0 }),
    ).toBeNull();
  });

  it("rejects a negative blocker_count", () => {
    expect(
      parseCurriculumDeletionPreview({
        ...VALID_DELETION_PREVIEW,
        blocker_count: -1,
      }),
    ).toBeNull();
  });

  it("rejects malformed dependency entries", () => {
    expect(
      parseCurriculumDeletionPreview({
        ...VALID_DELETION_PREVIEW,
        dependencies: [{ code: "sections", label: "Sections" }],
      }),
    ).toBeNull();
    expect(
      parseCurriculumDeletionPreview({
        ...VALID_DELETION_PREVIEW,
        dependencies: [{ code: "sections", label: "Sections", count: -1 }],
      }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseCurriculumDeletionPreview(null)).toBeNull();
    expect(parseCurriculumDeletionPreview("preview")).toBeNull();
    expect(parseCurriculumDeletionPreview([VALID_DELETION_PREVIEW])).toBeNull();
  });

  it("does not infer can_delete client-side — an internally inconsistent but well-typed payload is still accepted as backend-authoritative", () => {
    const inconsistent = {
      ...VALID_DELETION_PREVIEW,
      is_active: true,
      can_delete: true,
    };
    expect(parseCurriculumDeletionPreview(inconsistent)).toEqual(inconsistent);
  });
});

const FALLBACK_DELETE_MESSAGE = "We could not delete this record. Please try again.";

describe("parseCurriculumDeletionError", () => {
  it("parses an active_record conflict", () => {
    expect(
      parseCurriculumDeletionError(
        {
          code: "active_record",
          detail: "Deactivate this record before it can be permanently deleted.",
        },
        409,
        FALLBACK_DELETE_MESSAGE,
      ),
    ).toEqual({
      status: 409,
      code: "active_record",
      detail: "Deactivate this record before it can be permanently deleted.",
      blocker_count: null,
      dependencies: [],
    });
  });

  it("parses a has_dependencies conflict with blocker_count and dependencies", () => {
    expect(
      parseCurriculumDeletionError(
        {
          code: "has_dependencies",
          detail: "This record still has dependent data and cannot be permanently deleted.",
          blocker_count: 2,
          dependencies: [
            { code: "sections", label: "Sections", count: 2 },
          ],
        },
        409,
        FALLBACK_DELETE_MESSAGE,
      ),
    ).toEqual({
      status: 409,
      code: "has_dependencies",
      detail: "This record still has dependent data and cannot be permanently deleted.",
      blocker_count: 2,
      dependencies: [{ code: "sections", label: "Sections", count: 2 }],
    });
  });

  it("parses a deletion_conflict race error", () => {
    expect(
      parseCurriculumDeletionError(
        {
          code: "deletion_conflict",
          detail: "This record's dependencies changed and it can no longer be safely deleted.",
        },
        409,
        FALLBACK_DELETE_MESSAGE,
      ),
    ).toEqual({
      status: 409,
      code: "deletion_conflict",
      detail: "This record's dependencies changed and it can no longer be safely deleted.",
      blocker_count: null,
      dependencies: [],
    });
  });

  it("parses a detail-only 403 response with no code", () => {
    expect(
      parseCurriculumDeletionError(
        { detail: "Forbidden." },
        403,
        FALLBACK_DELETE_MESSAGE,
      ),
    ).toEqual({
      status: 403,
      code: null,
      detail: "Forbidden.",
      blocker_count: null,
      dependencies: [],
    });
  });

  it("parses a detail-only 404 response with no code", () => {
    expect(
      parseCurriculumDeletionError(
        { detail: "Not found." },
        404,
        FALLBACK_DELETE_MESSAGE,
      ),
    ).toEqual({
      status: 404,
      code: null,
      detail: "Not found.",
      blocker_count: null,
      dependencies: [],
    });
  });

  it("falls back to the generic message for a malformed or empty error body", () => {
    expect(parseCurriculumDeletionError(null, 500, FALLBACK_DELETE_MESSAGE)).toEqual({
      status: 500,
      code: null,
      detail: FALLBACK_DELETE_MESSAGE,
      blocker_count: null,
      dependencies: [],
    });
    expect(parseCurriculumDeletionError({}, 502, FALLBACK_DELETE_MESSAGE)).toEqual({
      status: 502,
      code: null,
      detail: FALLBACK_DELETE_MESSAGE,
      blocker_count: null,
      dependencies: [],
    });
    expect(
      parseCurriculumDeletionError("oops", 502, FALLBACK_DELETE_MESSAGE),
    ).toEqual({
      status: 502,
      code: null,
      detail: FALLBACK_DELETE_MESSAGE,
      blocker_count: null,
      dependencies: [],
    });
  });

  it("rejects an unrecognized code, falling back to null rather than trusting it", () => {
    expect(
      parseCurriculumDeletionError(
        { code: "some_future_code", detail: "Blocked." },
        409,
        FALLBACK_DELETE_MESSAGE,
      ),
    ).toEqual({
      status: 409,
      code: null,
      detail: "Blocked.",
      blocker_count: null,
      dependencies: [],
    });
  });

  it("drops malformed dependencies rather than propagating bad data", () => {
    expect(
      parseCurriculumDeletionError(
        {
          code: "has_dependencies",
          detail: "Blocked.",
          blocker_count: 1,
          dependencies: [{ code: "sections" }],
        },
        409,
        FALLBACK_DELETE_MESSAGE,
      ),
    ).toEqual({
      status: 409,
      code: "has_dependencies",
      detail: "Blocked.",
      blocker_count: 1,
      dependencies: [],
    });
  });
});
