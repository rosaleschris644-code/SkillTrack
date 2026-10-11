import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  confirmAdminBulkImport,
  previewAdminBulkImport,
} from "@/lib/accounts/client";
import { BULK_IMPORT_CONFLICT_DETAIL } from "@/lib/accounts/types";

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
const PREVIEW = {
  kind: "STUDENT_ROSTER",
  summary: {
    total_rows: 1,
    valid_rows: 1,
    invalid_rows: 0,
    can_confirm: true,
  },
  context: CONTEXT,
  rows: [
    {
      row_number: 2,
      data: {
        username: "student-one",
        first_name: "Student",
        last_name: "One",
        email: "",
      },
      errors: {},
      user_action: "CREATE",
      matched_user: null,
      enrollment_action: "CREATE",
      student: null,
      relationship_action: null,
    },
  ],
  errors: {},
} as const;
const CONFIRMATION = {
  kind: "STUDENT_ROSTER",
  summary: { created_users: 1, matched_users: 0, created_enrollments: 1, existing_enrollments: 0, verified_relationships: 0, already_verified_relationships: 0 },
  context: CONTEXT,
  rows: [
    {
      row_number: 2,
      user: {
        id: 20,
        username: "student-one",
        first_name: "Student",
        last_name: "One",
        email: "",
        role: "STUDENT",
      },
      student_enrollment: {
        id: 30,
        section_id: 7,
        start_date: "2030-06-01",
        end_date: null,
      },
      user_action: "CREATED",
      enrollment_action: "ENROLLED",
      student: null,
      relationship: null,
      relationship_action: null,
    },
  ],
} as const;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("bulk import browser client", () => {
  it("builds student preview FormData without manually setting Content-Type", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(PREVIEW), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const file = new File(["csv"], "students.csv", { type: "text/csv" });

    const result = await previewAdminBulkImport(
      {
        kind: "STUDENT_ROSTER",
        file,
        section_id: 7,
        start_date: "2030-06-01",
        end_date: null,
      },
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: true, status: 200, data: PREVIEW });
    const [path, options] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/admin/imports/preview");
    expect(options?.headers).toBeUndefined();
    expect(options?.body).toBeInstanceOf(FormData);
    const body = options?.body as FormData;
    expect(body.get("kind")).toBe("STUDENT_ROSTER");
    expect(body.get("file")).toBeInstanceOf(File);
    expect(body.get("section_id")).toBe("7");
    expect(body.get("start_date")).toBe("2030-06-01");
    expect(body.has("end_date")).toBe(false);
  });

  it("omits student context from teacher confirmation and parses 201", async () => {
    const teacherResult = {
      kind: "TEACHER",
      summary: { created_users: 1, matched_users: 0, created_enrollments: 0, existing_enrollments: 0, verified_relationships: 0, already_verified_relationships: 0 },
      context: null,
      rows: [
        {
          row_number: 2,
          user: {
            id: 21,
            username: "teacher-one",
            first_name: "Teacher",
            last_name: "One",
            email: "",
            role: "TEACHER",
          },
          student_enrollment: null,
          user_action: "CREATED",
          enrollment_action: null,
          student: null,
          relationship: null,
          relationship_action: null,
        },
      ],
    };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(teacherResult), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await confirmAdminBulkImport(
      {
        kind: "TEACHER",
        file: new File(["csv"], "teachers.csv", { type: "text/csv" }),
      },
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: true, status: 201, data: teacherResult });
    const body = fetchMock.mock.calls[0][1]?.body as FormData;
    expect([...body.keys()]).toEqual(["kind", "file"]);
    expect(fetchMock.mock.calls[0][1]?.headers).toBeUndefined();
  });

  it("represents a valid 409 conflict distinctly with its fresh preview", async () => {
    const conflict = { detail: BULK_IMPORT_CONFLICT_DETAIL, preview: PREVIEW };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(conflict), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await confirmAdminBulkImport(
      {
        kind: "STUDENT_ROSTER",
        file: new File(["csv"], "students.csv"),
        section_id: 7,
        start_date: "2030-06-01",
      },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      kind: "conflict",
      status: 409,
      data: conflict,
    });
  });

  it("parses request errors and safely rejects malformed responses", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ file: ["Upload a file."] }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const input = {
      kind: "TEACHER" as const,
      file: new File(["csv"], "teachers.csv"),
    };

    await expect(
      previewAdminBulkImport(input, new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      kind: "validation",
      status: 400,
      errors: { file: ["Upload a file."] },
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ...CONFIRMATION, password: "unsafe" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const malformed = await confirmAdminBulkImport(
      {
        kind: "STUDENT_ROSTER",
        file: new File(["csv"], "students.csv"),
        section_id: 7,
        start_date: "2030-06-01",
      },
      new AbortController().signal,
    );
    expect(malformed).toMatchObject({
      ok: false,
      kind: "failure",
      status: 502,
    });
  });
});
