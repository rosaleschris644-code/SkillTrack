import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentPortalBackend: vi.fn(),
}));

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import { GET, POST } from "@/app/api/parent/requests/route";

const mockRequestBackend = vi.mocked(requestParentPortalBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/parent/requests", () => {
  it("forwards the exact Django path", async () => {
    await GET();

    expect(mockRequestBackend).toHaveBeenCalledTimes(1);
    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/requests/",
        method: "GET",
      }),
    );
  });
});

describe("POST /api/parent/requests", () => {
  function jsonRequest(body: unknown) {
    return new Request("http://localhost/api/parent/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("forwards the submission_id body to the Django create endpoint", async () => {
    await POST(jsonRequest({ submission_id: 17 }));

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/requests/",
        method: "POST",
        body: { submission_id: 17 },
      }),
    );
  });

  it("passes through a 409 conflict body rather than collapsing it", async () => {
    const conflict = new Response(
      JSON.stringify({
        code: "parent_report_request.already_exists",
        detail: "A report request already exists for this result.",
      }),
      { status: 409 },
    );
    mockRequestBackend.mockResolvedValueOnce(conflict);

    const result = await POST(jsonRequest({ submission_id: 17 }));

    expect(result).toBe(conflict);
    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        passthroughErrorStatuses: new Set([409]),
      }),
    );
  });
});
