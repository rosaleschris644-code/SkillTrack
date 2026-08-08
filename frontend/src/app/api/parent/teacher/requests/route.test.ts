import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentPortalBackend: vi.fn(),
}));

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import { GET } from "@/app/api/parent/teacher/requests/route";

const mockRequestBackend = vi.mocked(requestParentPortalBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/parent/teacher/requests", () => {
  it("forwards the exact Django path", async () => {
    await GET();

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/teacher/requests/",
        method: "GET",
      }),
    );
  });

  it("returns exactly what the backend proxy resolves to", async () => {
    const sentinel = new Response(JSON.stringify([]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
    mockRequestBackend.mockResolvedValueOnce(sentinel);

    const result = await GET();

    expect(result).toBe(sentinel);
  });
});
