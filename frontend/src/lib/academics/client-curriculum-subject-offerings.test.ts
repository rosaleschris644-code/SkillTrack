import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loadCurriculumSubjectList,
  loadCurriculumSubjectOfferingList,
} from "@/lib/academics/client";

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const OFFERING = {
  id: 1,
  framework: { id: 1, code: "FW-A", name: "Framework Alpha" },
  subject: { id: 2, name: "Science" },
  grade_level: { id: 3, name: "Grade 7", position: 7 },
  course_type: "CORE",
  track: null,
  cluster: "",
  is_active: true,
};

describe("loadCurriculumSubjectOfferingList", () => {
  it("requests the teacher-readable route, not the admin config route", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [OFFERING]));

    await loadCurriculumSubjectOfferingList(new AbortController().signal);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/curriculum-subjects");
  });

  it("passes the AbortSignal through to fetch", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [OFFERING]));
    const controller = new AbortController();

    await loadCurriculumSubjectOfferingList(controller.signal);

    const [, options] = mockFetch.mock.calls[0];
    expect(options.signal).toBe(controller.signal);
  });

  it("preserves current fetch conventions (method, credentials, cache)", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [OFFERING]));

    await loadCurriculumSubjectOfferingList(new AbortController().signal);

    const [, options] = mockFetch.mock.calls[0];
    expect(options.method).toBe("GET");
    expect(options.credentials).toBe("same-origin");
    expect(options.cache).toBe("no-store");
  });

  it("surfaces a non-ok response as a structured error rather than an empty list", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 403 }));

    const result = await loadCurriculumSubjectOfferingList(
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: false, status: 403 });
  });

  it("parses the existing CurriculumSubject response shape unchanged", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [OFFERING]));

    const result = await loadCurriculumSubjectOfferingList(
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: true, status: 200, data: [OFFERING] });
  });
});

describe("loadCurriculumSubjectList (admin configuration loader)", () => {
  it("still requests the admin config route, unaffected by the new teacher loader", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [OFFERING]));

    await loadCurriculumSubjectList(
      { includeInactive: false },
      new AbortController().signal,
    );

    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/curriculum-subjects");
  });
});
