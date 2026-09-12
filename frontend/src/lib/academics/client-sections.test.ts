import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createSection,
  loadSections,
  updateSection,
} from "@/lib/academics/client";
import {
  parseSectionList,
  parseSectionRecord,
} from "@/lib/academics/types";

const mockFetch = vi.fn();

const SECTION = {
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

describe("Section parsing", () => {
  it("accepts the strict nested record and drops extra response data", () => {
    expect(parseSectionRecord({ ...SECTION, internal_note: "hidden" })).toEqual(
      SECTION,
    );
  });

  it("rejects malformed top-level Section fields", () => {
    expect(parseSectionRecord({ ...SECTION, id: "12" })).toBeNull();
    expect(parseSectionRecord({ ...SECTION, name: false })).toBeNull();
  });

  it("rejects malformed nested Academic Year fields", () => {
    expect(
      parseSectionRecord({
        ...SECTION,
        academic_year: { ...SECTION.academic_year, starts_on: "June 1" },
      }),
    ).toBeNull();
    expect(
      parseSectionRecord({
        ...SECTION,
        academic_year: { ...SECTION.academic_year, is_active: "yes" },
      }),
    ).toBeNull();
  });

  it("rejects malformed nested Grade Level fields", () => {
    expect(
      parseSectionRecord({
        ...SECTION,
        grade_level: { ...SECTION.grade_level, position: 0 },
      }),
    ).toBeNull();
    expect(
      parseSectionRecord({
        ...SECTION,
        grade_level: { ...SECTION.grade_level, is_active: 1 },
      }),
    ).toBeNull();
  });

  it("rejects malformed members in a Section list", () => {
    expect(parseSectionList([SECTION, { ...SECTION, grade_level: null }])).toBeNull();
  });
});

describe("Section client", () => {
  it("loads Sections through the same-origin BFF", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [SECTION]));
    const controller = new AbortController();

    const result = await loadSections(controller.signal);

    expect(result).toEqual({ ok: true, status: 200, data: [SECTION] });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/academics/sections",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      }),
    );
  });

  it("rejects a malformed successful list response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, [{ ...SECTION, academic_year: { id: 4 } }]),
    );

    await expect(loadSections()).resolves.toEqual({ ok: false, status: 502 });
  });

  it("creates a Section and parses the response", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, SECTION));

    const result = await createSection({
      name: "Rizal",
      academic_year: 4,
      grade_level: 7,
    });

    expect(result).toEqual({ ok: true, status: 201, data: SECTION });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/sections");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      name: "Rizal",
      academic_year: 4,
      grade_level: 7,
    });
  });

  it("updates only supplied Section fields and parses the response", async () => {
    const updated = { ...SECTION, name: "Mabini" };
    mockFetch.mockResolvedValueOnce(jsonResponse(200, updated));

    const result = await updateSection(12, { name: "Mabini" });

    expect(result).toEqual({ ok: true, status: 200, data: updated });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/sections/12");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ name: "Mabini" });
  });

  it("preserves only expected field errors and generic form errors", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        name: ["A Section with this name already exists."],
        academic_year: ["Select an active academic year."],
        grade_level: ["Select an active grade level."],
        non_field_errors: ["The Section could not be saved."],
        secret: ["must not cross the typed client contract"],
      }),
    );

    const result = await createSection({
      name: "Rizal",
      academic_year: 4,
      grade_level: 7,
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        name: "A Section with this name already exists.",
        academic_year: "Select an active academic year.",
        grade_level: "Select an active grade level.",
      },
      nonFieldError: "The Section could not be saved.",
    });
    expect(JSON.stringify(result)).not.toContain("must not cross");
  });
});
