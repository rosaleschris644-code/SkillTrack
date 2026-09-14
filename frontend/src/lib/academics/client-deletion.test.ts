import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteCurriculumSubject,
  deleteFramework,
  deleteGradeLevel,
  deleteSubject,
  deleteSkill,
  previewCurriculumSubjectDeletion,
  previewFrameworkDeletion,
  previewGradeLevelDeletion,
  previewSubjectDeletion,
  previewSkillDeletion,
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

const VALID_PREVIEW = {
  resource_type: "grade_level",
  resource_id: 1,
  is_active: false,
  requires_deactivation: false,
  has_blockers: false,
  blocker_count: 0,
  can_delete: true,
  dependencies: [],
};

it("parses Skill deletion previews through the shared resource contract", async () => {
  const preview = { ...VALID_PREVIEW, resource_type: "skill" };
  mockFetch.mockResolvedValueOnce(jsonResponse(200, preview));

  await expect(
    previewSkillDeletion(1, new AbortController().signal),
  ).resolves.toEqual({ ok: true, status: 200, data: preview });
});

const PREVIEW_FUNCTIONS = [
  {
    label: "previewGradeLevelDeletion",
    fn: previewGradeLevelDeletion,
    path: "/api/academics/config/grade-levels/1/deletion-preview",
  },
  {
    label: "previewFrameworkDeletion",
    fn: previewFrameworkDeletion,
    path: "/api/academics/config/frameworks/1/deletion-preview",
  },
  {
    label: "previewSubjectDeletion",
    fn: previewSubjectDeletion,
    path: "/api/academics/config/subjects/1/deletion-preview",
  },
  {
    label: "previewCurriculumSubjectDeletion",
    fn: previewCurriculumSubjectDeletion,
    path: "/api/academics/config/curriculum-subjects/1/deletion-preview",
  },
  {
    label: "previewSkillDeletion",
    fn: previewSkillDeletion,
    path: "/api/academics/config/skills/1/deletion-preview",
  },
] as const;

describe.each(PREVIEW_FUNCTIONS)("$label", ({ fn, path }) => {
  it("sends a GET request to the correct preview path", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, VALID_PREVIEW));

    await fn(1, new AbortController().signal);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe(path);
    expect(options.method).toBe("GET");
    expect(options.credentials).toBe("same-origin");
    expect(options.cache).toBe("no-store");
  });

  it("forwards the AbortSignal", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, VALID_PREVIEW));
    const controller = new AbortController();

    await fn(1, controller.signal);

    const [, options] = mockFetch.mock.calls[0];
    expect(options.signal).toBe(controller.signal);
  });

  it("parses a valid preview response", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, VALID_PREVIEW));

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({ ok: true, status: 200, data: VALID_PREVIEW });
  });

  it("propagates a 401", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 401 }));

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({ ok: false, status: 401 });
  });

  it("propagates a 403", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 403 }));

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({ ok: false, status: 403 });
  });

  it("propagates a 404", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 404 }));

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({ ok: false, status: 404 });
  });

  it("treats a malformed success payload as a failure", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, { ...VALID_PREVIEW, resource_type: "unknown" }),
    );

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({ ok: false, status: 502 });
  });

  it("propagates a network failure rather than swallowing it", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(fn(1, new AbortController().signal)).rejects.toThrow(
      "Failed to fetch",
    );
  });
});

const DELETE_FUNCTIONS = [
  {
    label: "deleteGradeLevel",
    fn: deleteGradeLevel,
    path: "/api/academics/config/grade-levels/1",
    fallback: "We could not delete the grade level. Please try again.",
  },
  {
    label: "deleteFramework",
    fn: deleteFramework,
    path: "/api/academics/config/frameworks/1",
    fallback:
      "We could not delete the curriculum framework. Please try again.",
  },
  {
    label: "deleteSubject",
    fn: deleteSubject,
    path: "/api/academics/config/subjects/1",
    fallback: "We could not delete the subject. Please try again.",
  },
  {
    label: "deleteCurriculumSubject",
    fn: deleteCurriculumSubject,
    path: "/api/academics/config/curriculum-subjects/1",
    fallback:
      "We could not delete the curriculum offering. Please try again.",
  },
  {
    label: "deleteSkill",
    fn: deleteSkill,
    path: "/api/academics/config/skills/1",
    fallback: "We could not delete the skill. Please try again.",
  },
] as const;

describe.each(DELETE_FUNCTIONS)("$label", ({ fn, path, fallback }) => {
  it("sends a DELETE request to the correct path with no body and no forced JSON content-type", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await fn(1, new AbortController().signal);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe(path);
    expect(options.method).toBe("DELETE");
    expect(options.credentials).toBe("same-origin");
    expect(options.cache).toBe("no-store");
    expect(options.body).toBeUndefined();
    expect(options.headers).toBeUndefined();
  });

  it("forwards the AbortSignal", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const controller = new AbortController();

    await fn(1, controller.signal);

    const [, options] = mockFetch.mock.calls[0];
    expect(options.signal).toBe(controller.signal);
  });

  it("treats 204 with an empty body as success", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({ ok: true, status: 204 });
  });

  it("parses an active_record 409 conflict", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(409, {
        code: "active_record",
        detail: "Deactivate this record before it can be permanently deleted.",
      }),
    );

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({
      ok: false,
      status: 409,
      error: {
        status: 409,
        code: "active_record",
        detail:
          "Deactivate this record before it can be permanently deleted.",
        blocker_count: null,
        dependencies: [],
      },
    });
  });

  it("parses a has_dependencies 409 conflict with blocker counts", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(409, {
        code: "has_dependencies",
        detail: "This record still has dependent data and cannot be permanently deleted.",
        blocker_count: 2,
        dependencies: [{ code: "sections", label: "Sections", count: 2 }],
      }),
    );

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({
      ok: false,
      status: 409,
      error: {
        status: 409,
        code: "has_dependencies",
        detail:
          "This record still has dependent data and cannot be permanently deleted.",
        blocker_count: 2,
        dependencies: [{ code: "sections", label: "Sections", count: 2 }],
      },
    });
  });

  it("parses a deletion_conflict race error", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(409, {
        code: "deletion_conflict",
        detail: "This record's dependencies changed and it can no longer be safely deleted.",
      }),
    );

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({
      ok: false,
      status: 409,
      error: {
        status: 409,
        code: "deletion_conflict",
        detail:
          "This record's dependencies changed and it can no longer be safely deleted.",
        blocker_count: null,
        dependencies: [],
      },
    });
  });

  it("parses a detail-only 401", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(401, { detail: "Authentication required." }),
    );

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({
      ok: false,
      status: 401,
      error: {
        status: 401,
        code: null,
        detail: "Authentication required.",
        blocker_count: null,
        dependencies: [],
      },
    });
  });

  it("parses a detail-only 403", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(403, { detail: "Forbidden." }));

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({
      ok: false,
      status: 403,
      error: {
        status: 403,
        code: null,
        detail: "Forbidden.",
        blocker_count: null,
        dependencies: [],
      },
    });
  });

  it("parses a detail-only 404", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(404, { detail: "Not found." }));

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({
      ok: false,
      status: 404,
      error: {
        status: 404,
        code: null,
        detail: "Not found.",
        blocker_count: null,
        dependencies: [],
      },
    });
  });

  it("falls back to a generic message for a malformed/empty error body", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const result = await fn(1, new AbortController().signal);

    expect(result).toEqual({
      ok: false,
      status: 500,
      error: {
        status: 500,
        code: null,
        detail: fallback,
        blocker_count: null,
        dependencies: [],
      },
    });
  });

  it("propagates a network failure rather than swallowing it", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(fn(1, new AbortController().signal)).rejects.toThrow(
      "Failed to fetch",
    );
  });
});
