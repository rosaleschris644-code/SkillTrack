import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentPortalBackend: vi.fn(),
}));

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import { GET } from "@/app/api/parent/teacher/requests/[requestId]/route";

const mockRequestBackend = vi.mocked(requestParentPortalBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/parent/teacher/requests/[requestId]", () => {
  it("forwards the exact Django detail path for a valid id", async () => {
    await GET(
      new Request("http://localhost/api/parent/teacher/requests/9"),
      { params: Promise.resolve({ requestId: "9" }) },
    );

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/teacher/requests/9/",
        method: "GET",
      }),
    );
  });

  it("rejects a non-positive-integer id before calling the backend", async () => {
    const response = await GET(
      new Request("http://localhost/api/parent/teacher/requests/0"),
      { params: Promise.resolve({ requestId: "0" }) },
    );

    expect(response.status).toBe(404);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });
});
