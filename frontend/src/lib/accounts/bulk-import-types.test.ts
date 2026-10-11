import { describe, expect, it } from "vitest";

import {
  BULK_IMPORT_CONFLICT_DETAIL,
  parseBulkImportConflict,
  parseBulkImportConfirmResult,
  parseBulkImportPreview,
  parseBulkImportRequestErrors,
} from "@/lib/accounts/types";

const CONTEXT = {
  section: { id: 7, name: "Rizal" },
  academic_year: {
    id: 3,
    name: "2030-2031",
    starts_on: "2030-06-01",
    ends_on: "2031-03-31",
  },
  grade_level: { id: 5, name: "Grade 7" },
  start_date: "2030-06-01",
  end_date: null,
} as const;

function previewRow(rowNumber: number, errors: Record<string, string[]> = {}, parent = false) {
  return {
    row_number: rowNumber,
    data: {
      username: `user-${rowNumber}`,
      first_name: "First",
      last_name: "Last",
      email: "user@example.com",
      ...(parent ? { student_username: "learner-one" } : {}),
    },
    errors,
    user_action: "CREATE",
    matched_user: null,
    enrollment_action: null,
    student: parent ? { id: 15, username: "learner-one", first_name: "Learner", last_name: "One", email: "", role: "STUDENT" } : null,
    relationship_action: parent ? "CREATE_AND_VERIFY" : null,
  };
}

function previewValue(
  kind: "STUDENT_ROSTER" | "TEACHER" | "PARENT_GUARDIAN" = "TEACHER",
  rows = [{ ...previewRow(2, {}, kind === "PARENT_GUARDIAN"), enrollment_action: kind === "STUDENT_ROSTER" ? "CREATE" : null }],
) {
  const invalidRows = rows.filter(
    (row) => Object.keys(row.errors).length > 0,
  ).length;
  return {
    kind,
    summary: {
      total_rows: rows.length,
      valid_rows: rows.length - invalidRows,
      invalid_rows: invalidRows,
      can_confirm: rows.length > 0 && invalidRows === 0,
    },
    context: kind === "STUDENT_ROSTER" ? CONTEXT : null,
    rows,
    errors: {},
  };
}

function confirmValue(kind: "STUDENT_ROSTER" | "TEACHER" | "PARENT_GUARDIAN") {
  const role =
    kind === "STUDENT_ROSTER"
      ? "STUDENT"
      : kind === "TEACHER"
        ? "TEACHER"
        : "PARENT";
  const enrollment =
    kind === "STUDENT_ROSTER"
      ? {
          id: 19,
          section_id: 7,
          start_date: "2030-06-01",
          end_date: null,
        }
      : null;
  return {
    kind,
    summary: {
      created_users: 1,
      matched_users: 0,
      created_enrollments: enrollment ? 1 : 0,
      existing_enrollments: 0,
      verified_relationships: kind === "PARENT_GUARDIAN" ? 1 : 0,
      already_verified_relationships: 0,
    },
    context: kind === "STUDENT_ROSTER" ? CONTEXT : null,
    rows: [
      {
        row_number: 2,
        user: {
          id: 11,
          username: "created-user",
          first_name: "Created",
          last_name: "User",
          email: "created@example.com",
          role,
        },
        student_enrollment: enrollment,
        user_action: "CREATED",
        enrollment_action: enrollment ? "ENROLLED" : null,
        student: kind === "PARENT_GUARDIAN" ? { id: 15, username: "learner-one", first_name: "Learner", last_name: "One", email: "", role: "STUDENT" } : null,
        relationship: kind === "PARENT_GUARDIAN" ? { id: 18, is_verified: true } : null,
        relationship_action: kind === "PARENT_GUARDIAN" ? "VERIFIED" : null,
      },
    ],
  };
}

describe("bulk import response parsers", () => {
  it.each(["STUDENT_ROSTER", "TEACHER", "PARENT_GUARDIAN"] as const)(
    "parses a valid %s preview with the required context shape",
    (kind) => {
      const value = previewValue(kind);
      expect(parseBulkImportPreview(value)).toEqual(value);
    },
  );

  it.each(["STUDENT_ROSTER", "TEACHER", "PARENT_GUARDIAN"] as const)(
    "parses a valid %s confirmation result",
    (kind) => {
      const value = confirmValue(kind);
      expect(parseBulkImportConfirmResult(value)).toEqual(value);
    },
  );

  it("parses a typed 409 conflict with a fresh preview", () => {
    const value = {
      detail: BULK_IMPORT_CONFLICT_DETAIL,
      preview: previewValue("TEACHER", [
        previewRow(2, { username: ["This username already exists."] }),
      ]),
    };
    expect(parseBulkImportConflict(value)).toEqual(value);
  });

  it("rejects malformed kinds, roles, and calendar dates", () => {
    expect(
      parseBulkImportPreview({ ...previewValue(), kind: "ADMIN" }),
    ).toBeNull();
    expect(
      parseBulkImportPreview({
        ...previewValue("STUDENT_ROSTER"),
        context: { ...CONTEXT, start_date: "2030-02-30" },
      }),
    ).toBeNull();
    const confirmation = confirmValue("TEACHER");
    expect(
      parseBulkImportConfirmResult({
        ...confirmation,
        rows: [
          {
            ...confirmation.rows[0],
            user: { ...confirmation.rows[0].user, role: "ADMIN" },
          },
        ],
      }),
    ).toBeNull();
  });

  it("rejects inconsistent matching and Parent relationship preview metadata", () => {
    const teacher = previewValue("TEACHER");
    expect(parseBulkImportPreview({ ...teacher, rows: [{ ...teacher.rows[0], matched_user: { id: 3, username: "other", first_name: "", last_name: "", email: "", role: "TEACHER" } }] })).toBeNull();
    const parent = previewValue("PARENT_GUARDIAN");
    expect(parseBulkImportPreview({ ...parent, rows: [{ ...parent.rows[0], student: null }] })).toBeNull();
    expect(parseBulkImportPreview({ ...parent, rows: [{ ...parent.rows[0], relationship_action: null }] })).toBeNull();
  });

  it("parses matched Student enrollment no-op and rejects summary miscounts", () => {
    const base = confirmValue("STUDENT_ROSTER");
    const matched = {
      ...base,
      summary: { ...base.summary, created_users: 0, matched_users: 1, created_enrollments: 0, existing_enrollments: 1 },
      rows: [{ ...base.rows[0], user_action: "MATCHED", enrollment_action: "EXISTING" }],
    };
    expect(parseBulkImportConfirmResult(matched)).toEqual(matched);
    expect(parseBulkImportConfirmResult({ ...matched, summary: { ...matched.summary, created_enrollments: 1 } })).toBeNull();
  });

  it("counts one matched Parent account across distinct learner rows", () => {
    const base = confirmValue("PARENT_GUARDIAN");
    const first = { ...base.rows[0], user_action: "MATCHED", relationship_action: "ALREADY_VERIFIED" };
    const second = { ...first, row_number: 3, student: { id: 16, username: "learner-two", first_name: "Learner", last_name: "Two", email: "", role: "STUDENT" }, relationship: { id: 19, is_verified: true } };
    const result = { ...base, summary: { ...base.summary, created_users: 0, matched_users: 1, verified_relationships: 0, already_verified_relationships: 2 }, rows: [first, second] };
    expect(parseBulkImportConfirmResult(result)).toEqual(result);
    expect(parseBulkImportConfirmResult({ ...result, summary: { ...result.summary, matched_users: 2 } })).toBeNull();
  });

  it("rejects invalid counts, row numbers, and summary inconsistencies", () => {
    const value = previewValue();
    expect(
      parseBulkImportPreview({
        ...value,
        rows: [{ ...value.rows[0], row_number: 0 }],
      }),
    ).toBeNull();
    expect(
      parseBulkImportPreview({
        ...value,
        summary: { ...value.summary, valid_rows: 2 },
      }),
    ).toBeNull();
    const confirmation = confirmValue("TEACHER");
    expect(
      parseBulkImportConfirmResult({
        ...confirmation,
        summary: { ...confirmation.summary, created_users: -1 },
      }),
    ).toBeNull();
  });

  it("rejects unknown row-error and sensitive structural fields", () => {
    expect(
      parseBulkImportPreview(
        previewValue("TEACHER", [
          previewRow(2, { password: ["must not cross"] }),
        ]),
      ),
    ).toBeNull();
    expect(
      parseBulkImportPreview({
        ...previewValue(),
        setup_token: "must not cross",
      }),
    ).toBeNull();
    expect(
      parseBulkImportRequestErrors({
        token: ["must not cross"],
      }),
    ).toBeNull();
  });

  it("accepts hundreds of rows but rejects more than the backend limit", () => {
    const hundreds = Array.from({ length: 250 }, (_, index) =>
      previewRow(index + 2),
    );
    expect(parseBulkImportPreview(previewValue("TEACHER", hundreds))).not.toBeNull();

    const tooMany = Array.from({ length: 1001 }, (_, index) =>
      previewRow(index + 2),
    );
    expect(parseBulkImportPreview(previewValue("TEACHER", tooMany))).toBeNull();
  });

  it("strictly parses only allowed bounded request-error fields", () => {
    const value = {
      file: ["Upload a .csv or .xlsx file."],
      non_field_errors: ["Review the request."],
    };
    expect(parseBulkImportRequestErrors(value)).toEqual(value);
    expect(
      parseBulkImportRequestErrors({ file: ["x"], unexpected: ["no"] }),
    ).toBeNull();
  });
});
