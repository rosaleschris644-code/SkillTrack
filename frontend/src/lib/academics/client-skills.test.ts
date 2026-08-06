import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadSkillList } from "@/lib/academics/client";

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

const SKILLS = [
  { id: 1, name: "Fractions" },
  { id: 2, name: "Algebra" },
];

describe("loadSkillList", () => {
  it("requests the existing unfiltered route when called with no filters", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, SKILLS));

    await loadSkillList(new AbortController().signal);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/skills");
  });

  it("requests the existing unfiltered route when called with an empty filters object", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, SKILLS));

    await loadSkillList(new AbortController().signal, {});

    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/skills");
  });

  it("encodes a valid curriculumSubjectId filter", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, SKILLS));

    await loadSkillList(new AbortController().signal, {
      curriculumSubjectId: 17,
    });

    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/skills?curriculum_subject=17");
  });

  it("passes the AbortSignal through to fetch", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, SKILLS));
    const controller = new AbortController();

    await loadSkillList(controller.signal);

    const [, options] = mockFetch.mock.calls[0];
    expect(options.signal).toBe(controller.signal);
  });

  it("preserves current fetch conventions (method, credentials, cache)", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, SKILLS));

    await loadSkillList(new AbortController().signal);

    const [, options] = mockFetch.mock.calls[0];
    expect(options.method).toBe("GET");
    expect(options.credentials).toBe("same-origin");
    expect(options.cache).toBe("no-store");
  });

  it("surfaces a non-ok response as a structured API error rather than an empty list", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, { curriculum_subject: ["Enter a valid curriculum subject ID."] }),
    );

    const result = await loadSkillList(new AbortController().signal, {
      curriculumSubjectId: 17,
    });

    expect(result).toEqual({ ok: false, status: 400 });
  });

  it("rejects a zero curriculumSubjectId before sending a request", async () => {
    await expect(
      loadSkillList(new AbortController().signal, { curriculumSubjectId: 0 }),
    ).rejects.toThrow();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("rejects a negative curriculumSubjectId before sending a request", async () => {
    await expect(
      loadSkillList(new AbortController().signal, {
        curriculumSubjectId: -1,
      }),
    ).rejects.toThrow();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("rejects a decimal curriculumSubjectId before sending a request", async () => {
    await expect(
      loadSkillList(new AbortController().signal, {
        curriculumSubjectId: 1.5,
      }),
    ).rejects.toThrow();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("rejects a NaN curriculumSubjectId before sending a request", async () => {
    await expect(
      loadSkillList(new AbortController().signal, {
        curriculumSubjectId: NaN,
      }),
    ).rejects.toThrow();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("rejects an Infinity curriculumSubjectId before sending a request", async () => {
    await expect(
      loadSkillList(new AbortController().signal, {
        curriculumSubjectId: Infinity,
      }),
    ).rejects.toThrow();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("parses the existing Skill response shape unchanged", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, SKILLS));

    const result = await loadSkillList(new AbortController().signal);

    expect(result).toEqual({ ok: true, status: 200, data: SKILLS });
  });
});
