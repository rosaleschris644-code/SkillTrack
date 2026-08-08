import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentPortalBackend: vi.fn(),
}));

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import { GET } from "@/app/api/parent/requests/[requestId]/route";

const mockRequestBackend = vi.mocked(requestParentPortalBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/parent/requests/[requestId]", () => {
  it("forwards the exact Django detail path for a valid id", async () => {
    await GET(new Request("http://localhost/api/parent/requests/17"), {
      params: Promise.resolve({ requestId: "17" }),
    });

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/requests/17/",
        method: "GET",
      }),
    );
  });

  it("rejects a non-positive-integer id before calling the backend", async () => {
    const response = await GET(
      new Request("http://localhost/api/parent/requests/not-a-number"),
      { params: Promise.resolve({ requestId: "not-a-number" }) },
    );

    expect(response.status).toBe(404);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("returns exactly what the backend proxy resolves to", async () => {
    const sentinel = new Response(
      JSON.stringify({ id: 17, status: "PENDING", report: null }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
    mockRequestBackend.mockResolvedValueOnce(sentinel);

    const result = await GET(
      new Request("http://localhost/api/parent/requests/17"),
      { params: Promise.resolve({ requestId: "17" }) },
    );

    expect(result).toBe(sentinel);
  });
});
