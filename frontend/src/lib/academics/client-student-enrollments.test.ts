import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createStudentEnrollment,
  loadStudentEnrollments,
  updateStudentEnrollment,
} from "@/lib/academics/client";
import {
  parseStudentEnrollmentList,
  parseStudentEnrollmentRecord,
} from "@/lib/academics/types";

const mockFetch = vi.fn();

const ENROLLMENT = {
  id: 41,
  student: {
    id: 32,
    username: "grace",
    first_name: "Grace",
    last_name: "Hopper",
    is_active: true,
  },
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

describe("Student Enrollment parsing", () => {
  it("accepts the exact nested record and list response", () => {
    expect(parseStudentEnrollmentRecord(ENROLLMENT)).toEqual(ENROLLMENT);
    expect(parseStudentEnrollmentList([ENROLLMENT])).toEqual([ENROLLMENT]);
  });

  it.each(["UPCOMING", "CURRENT", "ENDED"] as const)(
    "accepts the %s status",
    (status) => {
      const enrollment = { ...ENROLLMENT, status };
      expect(parseStudentEnrollmentRecord(enrollment)).toEqual(enrollment);
    },
  );

  it.each([0, -1])("rejects the non-positive record id %i", (id) => {
    expect(parseStudentEnrollmentRecord({ ...ENROLLMENT, id })).toBeNull();
  });

  it.each([
    ["id", "41"],
    ["start_date", "June 1, 2026"],
    ["end_date", "2026-02-30"],
    ["effective_end_date", "2027/03/31"],
    ["status", "ACTIVE"],
  ])("rejects an invalid %s", (field, value) => {
    expect(
      parseStudentEnrollmentRecord({ ...ENROLLMENT, [field]: value }),
    ).toBeNull();
  });

  it("rejects malformed nested student and Section records", () => {
    expect(
      parseStudentEnrollmentRecord({
        ...ENROLLMENT,
        student: { ...ENROLLMENT.student, is_active: "yes" },
      }),
    ).toBeNull();
    expect(
      parseStudentEnrollmentRecord({
        ...ENROLLMENT,
        section: { ...ENROLLMENT.section, grade_level: null },
      }),
    ).toBeNull();
  });

  it("rejects malformed members in a list", () => {
    expect(
      parseStudentEnrollmentList([
        ENROLLMENT,
        { ...ENROLLMENT, status: "ACTIVE" },
      ]),
    ).toBeNull();
  });
});

describe("Student Enrollment client", () => {
  it("loads the collection and forwards an AbortSignal", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [ENROLLMENT]));
    const controller = new AbortController();

    const result = await loadStudentEnrollments({}, controller.signal);

    expect(result).toEqual({ ok: true, status: 200, data: [ENROLLMENT] });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/academics/student-enrollments",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      }),
    );
  });

  it("adds an encoded section filter", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [ENROLLMENT]));

    await loadStudentEnrollments({ sectionId: 12 });

    expect(mockFetch.mock.calls[0][0]).toBe(
      "/api/academics/student-enrollments?section=12",
    );
  });

  it("preserves a non-success HTTP status", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(403, { detail: "Forbidden." }));

    await expect(loadStudentEnrollments()).resolves.toEqual({
      ok: false,
      status: 403,
    });
  });

  it("maps malformed success payloads to a safe 502 result", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, [{ ...ENROLLMENT, status: "ACTIVE" }]),
    );

    await expect(loadStudentEnrollments()).resolves.toEqual({
      ok: false,
      status: 502,
    });
  });

  it("creates an enrollment with the exact numeric and date payload", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, ENROLLMENT));
    const input = {
      student: 32,
      section: 12,
      start_date: "2026-06-01",
      end_date: null,
    };

    const result = await createStudentEnrollment(input);

    expect(result).toEqual({ ok: true, status: 201, data: ENROLLMENT });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/student-enrollments");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual(input);
  });

  it("patches only caller-provided fields", async () => {
    const updated = { ...ENROLLMENT, end_date: "2027-02-28" };
    mockFetch.mockResolvedValueOnce(jsonResponse(200, updated));

    const result = await updateStudentEnrollment(41, {
      end_date: "2027-02-28",
    });

    expect(result).toEqual({ ok: true, status: 200, data: updated });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/student-enrollments/41");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ end_date: "2027-02-28" });
  });

  it("serializes an explicit null end date instead of omitting it", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, ENROLLMENT));

    await updateStudentEnrollment(41, { end_date: null });

    const [, options] = mockFetch.mock.calls[0];
    expect(JSON.parse(options.body)).toEqual({ end_date: null });
  });

  it("maps PATCH field and non-field errors without exposing unexpected keys", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        end_date: ["End date must not precede start date."],
        non_field_errors: ["The enrollment dates overlap."],
        authorization: ["must not cross the typed client contract"],
      }),
    );

    const result = await updateStudentEnrollment(41, {
      end_date: "2026-05-31",
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        end_date: "End date must not precede start date.",
      },
      nonFieldError: "The enrollment dates overlap.",
    });
    expect(JSON.stringify(result)).not.toContain("authorization");
    expect(JSON.stringify(result)).not.toContain("must not cross");
  });

  it("maps a malformed PATCH success payload to a safe 502 failure", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, { ...ENROLLMENT, effective_end_date: null }),
    );

    const result = await updateStudentEnrollment(41, { end_date: null });

    expect(result).toEqual({
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError:
        "We could not save the student enrollment. Please try again.",
    });
  });

  it("preserves only expected field and non-field errors", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        student: ["Select an active student."],
        section: ["Select an operational Section."],
        non_field_errors: ["The enrollment dates overlap."],
        secret: ["must not cross the typed client contract"],
      }),
    );

    const result = await createStudentEnrollment({
      student: 32,
      section: 12,
      start_date: "2026-06-01",
      end_date: null,
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        student: "Select an active student.",
        section: "Select an operational Section.",
      },
      nonFieldError: "The enrollment dates overlap.",
    });
    expect(JSON.stringify(result)).not.toContain("must not cross");
  });
});
