import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTeacherClassAssignment,
  deleteTeacherClassAssignment,
  loadTeacherClassAssignments,
  updateTeacherClassAssignment,
} from "@/lib/academics/client";
import {
  parseTeacherClassAssignmentList,
  parseTeacherClassAssignmentRecord,
} from "@/lib/academics/types";

const mockFetch = vi.fn();

const ASSIGNMENT = {
  id: 27,
  teaching_class: {
    id: 18,
    section: {
      id: 12,
      name: "Rizal",
      academic_year: {
        id: 4,
        name: "2026-2027",
        starts_on: "2026-06-01",
        ends_on: "2027-03-31",
        is_active: true,
      },
      grade_level: {
        id: 7,
        name: "Grade 7",
        position: 7,
        is_active: true,
      },
    },
    subject: {
      id: 9,
      name: "Mathematics",
      is_active: true,
    },
    is_active: true,
  },
  teacher: {
    id: 31,
    username: "ada",
    first_name: "Ada",
    last_name: "Lovelace",
    is_active: true,
  },
  role: "PRIMARY",
  start_date: "2026-06-01",
  end_date: null,
  effective_end_date: "2027-03-31",
  status: "CURRENT",
} as const;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
});

describe("Teacher Class Assignment parsing", () => {
  it("accepts the exact nested response with a nullable end date", () => {
    expect(parseTeacherClassAssignmentRecord(ASSIGNMENT)).toEqual(ASSIGNMENT);
    expect(parseTeacherClassAssignmentList([ASSIGNMENT])).toEqual([
      ASSIGNMENT,
    ]);
  });

  it("accepts a valid explicit end date", () => {
    const assignment = { ...ASSIGNMENT, end_date: "2027-02-28" };
    expect(parseTeacherClassAssignmentRecord(assignment)).toEqual(assignment);
  });

  it("rejects a malformed assignment teacher", () => {
    expect(
      parseTeacherClassAssignmentRecord({
        ...ASSIGNMENT,
        teacher: { ...ASSIGNMENT.teacher, is_active: "yes" },
      }),
    ).toBeNull();
  });

  it.each([
    ["role", "OWNER"],
    ["status", "ACTIVE"],
    ["start_date", "June 1, 2026"],
    ["end_date", "2026-02-30"],
    ["effective_end_date", "2027/03/31"],
  ])("rejects an invalid %s", (field, value) => {
    expect(
      parseTeacherClassAssignmentRecord({
        ...ASSIGNMENT,
        [field]: value,
      }),
    ).toBeNull();
  });

  it("rejects a malformed nested Teaching Class", () => {
    expect(
      parseTeacherClassAssignmentRecord({
        ...ASSIGNMENT,
        teaching_class: {
          ...ASSIGNMENT.teaching_class,
          section: null,
        },
      }),
    ).toBeNull();
  });

  it("rejects malformed members in an assignment list", () => {
    expect(
      parseTeacherClassAssignmentList([
        ASSIGNMENT,
        { ...ASSIGNMENT, role: "OWNER" },
      ]),
    ).toBeNull();
  });
});

describe("Teacher Class Assignment client", () => {
  it("loads the collection and forwards an AbortSignal", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [ASSIGNMENT]));
    const controller = new AbortController();

    const result = await loadTeacherClassAssignments(
      {},
      controller.signal,
    );

    expect(result).toEqual({ ok: true, status: 200, data: [ASSIGNMENT] });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/academics/teacher-class-assignments",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      }),
    );
  });

  it("adds the teaching_class filter", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [ASSIGNMENT]));

    await loadTeacherClassAssignments({ teachingClassId: 18 });

    expect(mockFetch.mock.calls[0][0]).toBe(
      "/api/academics/teacher-class-assignments?teaching_class=18",
    );
  });

  it("maps a malformed success payload to a safe 502 result", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, [{ ...ASSIGNMENT, status: "ACTIVE" }]),
    );

    const result = await loadTeacherClassAssignments();

    expect(result).toEqual({ ok: false, status: 502 });
  });

  it("creates an assignment with the exact numeric and date payload", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, ASSIGNMENT));
    const input = {
      teaching_class: 18,
      teacher: 31,
      role: "PRIMARY" as const,
      start_date: "2026-06-01",
      end_date: null,
    };

    const result = await createTeacherClassAssignment(input);

    expect(result).toEqual({ ok: true, status: 201, data: ASSIGNMENT });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/teacher-class-assignments");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual(input);
  });

  it("preserves only expected create field and non-field errors", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        teacher: ["Select an active teacher."],
        non_field_errors: ["The assignment could not be created."],
        secret: ["must not cross the typed client contract"],
      }),
    );

    const result = await createTeacherClassAssignment({
      teaching_class: 18,
      teacher: 31,
      role: "PRIMARY",
      start_date: "2026-06-01",
      end_date: null,
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: { teacher: "Select an active teacher." },
      nonFieldError: "The assignment could not be created.",
    });
    expect(JSON.stringify(result)).not.toContain("must not cross");
  });

  it("patches only caller-provided fields", async () => {
    const updated = { ...ASSIGNMENT, end_date: "2027-02-28" };
    mockFetch.mockResolvedValueOnce(jsonResponse(200, updated));

    const result = await updateTeacherClassAssignment(27, {
      end_date: "2027-02-28",
    });

    expect(result).toEqual({ ok: true, status: 200, data: updated });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/teacher-class-assignments/27");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ end_date: "2027-02-28" });
  });

  it("preserves structured service errors on update", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        teaching_class: [
          "This change would leave a co-teacher assignment without coverage.",
        ],
      }),
    );

    const result = await updateTeacherClassAssignment(27, {
      end_date: "2026-06-30",
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        teaching_class:
          "This change would leave a co-teacher assignment without coverage.",
      },
      nonFieldError: null,
    });
  });

  it("treats an empty 204 DELETE response as success", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const controller = new AbortController();

    const result = await deleteTeacherClassAssignment(
      27,
      controller.signal,
    );

    expect(result).toEqual({ ok: true, status: 204 });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/academics/teacher-class-assignments/27",
      {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      },
    );
  });

  it("preserves structured field and non-field DELETE errors", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        teaching_class: [
          "This change would leave a co-teacher assignment without coverage.",
        ],
        non_field_errors: ["The assignment could not be deleted."],
      }),
    );

    const result = await deleteTeacherClassAssignment(27);

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        teaching_class:
          "This change would leave a co-teacher assignment without coverage.",
      },
      nonFieldError: "The assignment could not be deleted.",
    });
  });
});
