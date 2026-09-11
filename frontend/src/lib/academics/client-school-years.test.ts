import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  activateAcademicYear,
  createAcademicYear,
  loadAcademicYearList,
  updateAcademicYear,
} from "@/lib/academics/client";
import {
  parseAcademicYearList,
  parseAcademicYearRecord,
} from "@/lib/academics/types";

const mockFetch = vi.fn();

const SCHOOL_YEAR = {
  id: 7,
  name: "2026-2027",
  starts_on: "2026-06-01",
  ends_on: "2027-03-31",
  is_active: false,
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

describe("Academic Year parsing", () => {
  it("accepts only the expected typed record and drops extra response data", () => {
    expect(
      parseAcademicYearRecord({ ...SCHOOL_YEAR, internal_note: "hidden" }),
    ).toEqual(SCHOOL_YEAR);
  });

  it("rejects malformed records and malformed list members", () => {
    expect(parseAcademicYearRecord({ ...SCHOOL_YEAR, starts_on: "June 1" })).toBeNull();
    expect(parseAcademicYearRecord({ ...SCHOOL_YEAR, is_active: "yes" })).toBeNull();
    expect(parseAcademicYearList([SCHOOL_YEAR, { id: 8 }])).toBeNull();
  });
});

describe("loadAcademicYearList", () => {
  it("loads and parses School Years through the same-origin BFF", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [SCHOOL_YEAR]));
    const controller = new AbortController();

    const result = await loadAcademicYearList(controller.signal);

    expect(result).toEqual({ ok: true, status: 200, data: [SCHOOL_YEAR] });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/academics/academic-years",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      }),
    );
  });

  it("rejects a malformed successful response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, [{ ...SCHOOL_YEAR, ends_on: null }]),
    );

    await expect(
      loadAcademicYearList(new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 502 });
  });
});

describe("Academic Year mutations", () => {
  it("creates with metadata only and parses the inactive result", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, SCHOOL_YEAR));

    const result = await createAcademicYear(
      {
        name: "2026-2027",
        starts_on: "2026-06-01",
        ends_on: "2027-03-31",
      },
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: true, status: 201, data: SCHOOL_YEAR });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/academic-years");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      name: "2026-2027",
      starts_on: "2026-06-01",
      ends_on: "2027-03-31",
    });
    expect(JSON.parse(options.body)).not.toHaveProperty("is_active");
  });

  it("parses only approved field and form errors", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        starts_on: ["This academic year overlaps another year."],
        ends_on: ["The end date must be after the start date."],
        non_field_errors: ["The dates conflict."],
        is_active: ["Unapproved field."],
      }),
    );

    const result = await createAcademicYear(
      { name: "X", starts_on: "2026-06-01", ends_on: "2027-03-31" },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        starts_on: "This academic year overlaps another year.",
        ends_on: "The end date must be after the start date.",
      },
      nonFieldError: "The dates conflict.",
    });
  });

  it("patches only the supplied editable metadata", async () => {
    const updated = { ...SCHOOL_YEAR, name: "SY 2026-2027" };
    mockFetch.mockResolvedValueOnce(jsonResponse(200, updated));

    const result = await updateAcademicYear(
      7,
      { name: "SY 2026-2027" },
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: true, status: 200, data: updated });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/academic-years/7");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ name: "SY 2026-2027" });
  });

  it("activates through the dedicated action with an empty JSON body", async () => {
    const activated = { ...SCHOOL_YEAR, is_active: true };
    mockFetch.mockResolvedValueOnce(jsonResponse(200, activated));

    const result = await activateAcademicYear(
      7,
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: true, status: 200, data: activated });
    const [path, options] = mockFetch.mock.calls[0];
    expect(path).toBe("/api/academics/academic-years/7/activate");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({});
  });
});
