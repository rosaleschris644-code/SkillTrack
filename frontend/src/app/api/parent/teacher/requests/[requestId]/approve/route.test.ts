import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentPortalBackend: vi.fn(),
}));

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import { POST } from "@/app/api/parent/teacher/requests/[requestId]/approve/route";

const mockRequestBackend = vi.mocked(requestParentPortalBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

function postRequest(url: string) {
  return new Request(url, { method: "POST" });
}

describe("POST /api/parent/teacher/requests/[requestId]/approve", () => {
  it("forwards the exact Django approve path for a valid id", async () => {
    await POST(
      postRequest("http://localhost/api/parent/teacher/requests/9/approve"),
      { params: Promise.resolve({ requestId: "9" }) },
    );

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/teacher/requests/9/approve/",
        method: "POST",
        passthroughErrorStatuses: new Set([409]),
        parsePassthroughError: expect.any(Function),
      }),
    );
  });

  it("strictly allowlists the stale-official-result conflict", async () => {
    await POST(
      postRequest("http://localhost/api/parent/teacher/requests/9/approve"),
      { params: Promise.resolve({ requestId: "9" }) },
    );
    const options = mockRequestBackend.mock.calls[0]?.[0];
    const parser = options?.parsePassthroughError;
    const stale = {
      code: "parent_report_request.result_changed",
      detail: "This result is no longer the learner's official result.",
    };
    expect(parser?.(stale, 409)).toEqual(stale);
    expect(parser?.({ ...stale, token: "unsafe" }, 409)).toBeNull();
    expect(parser?.({ code: "unexpected", detail: "private" }, 409)).toBeNull();
  });

  it("rejects a non-positive-integer id before calling the backend", async () => {
    const response = await POST(
      postRequest(
        "http://localhost/api/parent/teacher/requests/bad/approve",
      ),
      { params: Promise.resolve({ requestId: "bad" }) },
    );

    expect(response.status).toBe(404);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("passes through a 409 conflict for an already-reviewed request", async () => {
    const conflict = new Response(
      JSON.stringify({
        code: "parent_report_request.invalid_transition",
        detail: "This request has already been reviewed.",
      }),
      { status: 409 },
    );
    mockRequestBackend.mockResolvedValueOnce(conflict);

    const result = await POST(
      postRequest("http://localhost/api/parent/teacher/requests/9/approve"),
      { params: Promise.resolve({ requestId: "9" }) },
    );

    expect(result).toBe(conflict);
  });
});
