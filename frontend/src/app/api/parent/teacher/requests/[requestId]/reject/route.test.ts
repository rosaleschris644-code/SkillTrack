import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentPortalBackend: vi.fn(),
}));

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import { POST } from "@/app/api/parent/teacher/requests/[requestId]/reject/route";

const mockRequestBackend = vi.mocked(requestParentPortalBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

function postRequest(url: string) {
  return new Request(url, { method: "POST" });
}

describe("POST /api/parent/teacher/requests/[requestId]/reject", () => {
  it("forwards the exact Django reject path for a valid id", async () => {
    await POST(
      postRequest("http://localhost/api/parent/teacher/requests/9/reject"),
      { params: Promise.resolve({ requestId: "9" }) },
    );

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/teacher/requests/9/reject/",
        method: "POST",
        passthroughErrorStatuses: new Set([409]),
      }),
    );
  });

  it("rejects a non-positive-integer id before calling the backend", async () => {
    const response = await POST(
      postRequest("http://localhost/api/parent/teacher/requests/bad/reject"),
      { params: Promise.resolve({ requestId: "bad" }) },
    );

    expect(response.status).toBe(404);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });
});
