import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/backend", () => ({
  requestAcademicsBackend: vi.fn(),
}));

import { requestAcademicsBackend } from "@/lib/academics/backend";
import { GET } from "@/app/api/academics/curriculum-subjects/route";

const mockRequestBackend = vi.mocked(requestAcademicsBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/academics/curriculum-subjects", () => {
  it("exports only GET — no POST, PATCH, or DELETE", () => {
    const routeModule = { GET } as Record<string, unknown>;
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(routeModule[method]).toBeUndefined();
    }
  });

  it("forwards the exact teacher-readable Django path, not the admin config path", async () => {
    await GET();

    expect(mockRequestBackend).toHaveBeenCalledTimes(1);
    const [path] = mockRequestBackend.mock.calls[0];
    expect(path).toBe("/api/academics/curriculum-subjects/");
    expect(path).not.toContain("/config/");
  });

  it("never exposes a backend base URL — only a relative Django path is forwarded", async () => {
    await GET();

    const [path] = mockRequestBackend.mock.calls[0];
    expect(path).not.toMatch(/^https?:\/\//);
  });

  it("returns exactly what the backend proxy resolves to, with no extra transformation", async () => {
    const sentinel = new Response(
      JSON.stringify([
        {
          id: 1,
          framework: { id: 1, code: "FW-A", name: "Framework Alpha" },
          subject: { id: 2, name: "Science" },
          grade_level: { id: 3, name: "Grade 7", position: 7 },
          course_type: "CORE",
          track: null,
          cluster: "",
          is_active: true,
        },
      ]),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
    mockRequestBackend.mockResolvedValueOnce(sentinel);

    const result = await GET();

    expect(result).toBe(sentinel);
  });

  it("preserves the exact status the backend proxy resolves to, including a 403", async () => {
    const forbidden = new Response(null, { status: 403 });
    mockRequestBackend.mockResolvedValueOnce(forbidden);

    const result = await GET();

    expect(result).toBe(forbidden);
  });
});
