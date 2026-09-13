import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTeachingClass,
  loadTeachingClasses,
  updateTeachingClass,
} from "@/lib/academics/client";
import {
  parseTeachingClassList,
  parseTeachingClassRecord,
} from "@/lib/academics/types";

const mockFetch = vi.fn();

const TEACHING_CLASS = {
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
};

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

describe("Teaching Class parsing", () => {
  it("accepts the strict nested record and drops extra response data", () => {
    expect(
      parseTeachingClassRecord({
        ...TEACHING_CLASS,
        internal_note: "hidden",
      }),
    ).toEqual(TEACHING_CLASS);
  });

  it("parses a valid list", () => {
    expect(parseTeachingClassList([TEACHING_CLASS])).toEqual([
      TEACHING_CLASS,
    ]);
  });

  it("rejects a malformed top-level id", () => {
    expect(
      parseTeachingClassRecord({ ...TEACHING_CLASS, id: "18" }),
    ).toBeNull();
  });

  it("rejects a malformed Section", () => {
    expect(
      parseTeachingClassRecord({ ...TEACHING_CLASS, section: null }),
    ).toBeNull();
  });

  it("rejects a malformed nested Academic Year", () => {
    expect(
      parseTeachingClassRecord({
        ...TEACHING_CLASS,
        section: {
          ...TEACHING_CLASS.section,
          academic_year: {
            ...TEACHING_CLASS.section.academic_year,
            starts_on: "June 1",
          },
        },
      }),
    ).toBeNull();
  });

  it("rejects a malformed nested Grade Level", () => {
    expect(
      parseTeachingClassRecord({
        ...TEACHING_CLASS,
        section: {
          ...TEACHING_CLASS.section,
          grade_level: {
            ...TEACHING_CLASS.section.grade_level,
            position: 0,
          },
        },
      }),
    ).toBeNull();
  });

  it("rejects a malformed Subject", () => {
    expect(
      parseTeachingClassRecord({
        ...TEACHING_CLASS,
        subject: { ...TEACHING_CLASS.subject, is_active: "yes" },
      }),
    ).toBeNull();
  });

  it("rejects a malformed active flag", () => {
    expect(
      parseTeachingClassRecord({ ...TEACHING_CLASS, is_active: 1 }),
    ).toBeNull();
  });

  it("rejects malformed members in a Teaching Class list", () => {
    expect(
      parseTeachingClassList([
        TEACHING_CLASS,
        { ...TEACHING_CLASS, subject: null },
      ]),
    ).toBeNull();
  });
});

describe("Teaching Class client", () => {
  it("loads Teaching Classes through the same-origin BFF", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [TEACHING_CLASS]));
    const controller = new AbortController();

    const result = await loadTeachingClasses(controller.signal);

    expect(result).toEqual({
      ok: true,
      status: 200,
      data: [TEACHING_CLASS],
    });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/academics/teaching-classes",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      }),
    );
  });

  it("creates a Teaching Class with the exact payload", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, TEACHING_CLASS));
    const input = { section: 12, subject: 9, is_active: true };

    const result = await createTeachingClass(input);

    expect(result).toEqual({
      ok: true,
      status: 201,
      data: TEACHING_CLASS,
    });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/teaching-classes");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual(input);
  });

  it("updates only the supplied Teaching Class fields", async () => {
    const updated = { ...TEACHING_CLASS, is_active: false };
    mockFetch.mockResolvedValueOnce(jsonResponse(200, updated));

    const result = await updateTeachingClass(18, { is_active: false });

    expect(result).toEqual({ ok: true, status: 200, data: updated });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/teaching-classes/18");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ is_active: false });
  });

  it("maps only expected Teaching Class field errors", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        section: ["Select a valid section."],
        subject: ["Select an active subject."],
        is_active: ["Must be a valid boolean."],
        secret: ["must not cross the typed client contract"],
      }),
    );

    const result = await createTeachingClass({
      section: 12,
      subject: 9,
      is_active: true,
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        section: "Select a valid section.",
        subject: "Select an active subject.",
        is_active: "Must be a valid boolean.",
      },
      nonFieldError: null,
    });
    expect(JSON.stringify(result)).not.toContain("must not cross");
  });

  it("preserves the generic non-field error path", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        non_field_errors: ["This class could not be saved."],
      }),
    );

    const result = await updateTeachingClass(18, { subject: 10 });

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError: "This class could not be saved.",
    });
  });
});
