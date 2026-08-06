import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/backend", () => ({
  requestAcademicsBackend: vi.fn(),
}));

import { requestAcademicsBackend } from "@/lib/academics/backend";
import { GET } from "@/app/api/academics/skills/route";

const mockRequestBackend = vi.mocked(requestAcademicsBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

function forwardedPath(): string {
  return mockRequestBackend.mock.calls[0][0];
}

describe("GET /api/academics/skills", () => {
  it("exports only GET", () => {
    const routeModule = { GET } as Record<string, unknown>;
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(routeModule[method]).toBeUndefined();
    }
  });

  it("calls the Django Skill endpoint unchanged when curriculum_subject is omitted", async () => {
    await GET(new Request("http://localhost/api/academics/skills"));

    expect(mockRequestBackend).toHaveBeenCalledTimes(1);
    expect(forwardedPath()).toBe("/api/academics/skills/");
    expect(forwardedPath()).not.toContain("?");
  });

  it("forwards a valid curriculum_subject value unchanged", async () => {
    await GET(
      new Request(
        "http://localhost/api/academics/skills?curriculum_subject=17",
      ),
    );

    expect(forwardedPath()).toBe("/api/academics/skills/?curriculum_subject=17");
  });

  it("forwards an invalid non-numeric curriculum_subject value unchanged rather than dropping or normalizing it", async () => {
    await GET(
      new Request(
        "http://localhost/api/academics/skills?curriculum_subject=abc",
      ),
    );

    expect(forwardedPath()).toBe(
      "/api/academics/skills/?curriculum_subject=abc",
    );
  });

  it("forwards an invalid negative curriculum_subject value unchanged", async () => {
    await GET(
      new Request(
        "http://localhost/api/academics/skills?curriculum_subject=-1",
      ),
    );

    expect(forwardedPath()).toBe(
      "/api/academics/skills/?curriculum_subject=-1",
    );
  });

  it("forwards an invalid zero curriculum_subject value unchanged", async () => {
    await GET(
      new Request(
        "http://localhost/api/academics/skills?curriculum_subject=0",
      ),
    );

    expect(forwardedPath()).toBe(
      "/api/academics/skills/?curriculum_subject=0",
    );
  });

  it("forwards an invalid decimal curriculum_subject value unchanged", async () => {
    await GET(
      new Request(
        "http://localhost/api/academics/skills?curriculum_subject=1.5",
      ),
    );

    expect(forwardedPath()).toBe(
      "/api/academics/skills/?curriculum_subject=1.5",
    );
  });

  /**
   * buildAcademicsListPath (the project's shared query-forwarding helper,
   * already used identically by every other academics list route) reads
   * each allow-listed param with URLSearchParams#get, which returns only
   * the first occurrence — it cannot preserve repeated values. This test
   * documents that exact, pre-existing limitation for curriculum_subject
   * rather than claiming duplicate-value support the route doesn't have.
   */
  it("collapses repeated curriculum_subject values to only the first occurrence", async () => {
    await GET(
      new Request(
        "http://localhost/api/academics/skills?curriculum_subject=1&curriculum_subject=2",
      ),
    );

    expect(forwardedPath()).toBe("/api/academics/skills/?curriculum_subject=1");
  });

  it("ignores unrelated query parameters", async () => {
    await GET(
      new Request("http://localhost/api/academics/skills?unrelated=1"),
    );

    expect(forwardedPath()).toBe("/api/academics/skills/");
  });

  it("never exposes a backend base URL — only a relative Django path is forwarded", async () => {
    await GET(new Request("http://localhost/api/academics/skills"));

    expect(forwardedPath()).not.toMatch(/^https?:\/\//);
  });

  it("returns exactly what the backend proxy resolves to, with no extra transformation", async () => {
    const sentinel = new Response(
      JSON.stringify([{ id: 1, name: "Fractions" }]),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
    mockRequestBackend.mockResolvedValueOnce(sentinel);

    const result = await GET(new Request("http://localhost/api/academics/skills"));

    expect(result).toBe(sentinel);
  });
});
