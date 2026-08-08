import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/accounts/backend", () => ({
  requestAccountsBackend: vi.fn(),
}));

import { requestAccountsBackend } from "@/lib/accounts/backend";
import { PATCH } from "@/app/api/admin/users/[userId]/status/route";

const mockRequestBackend = vi.mocked(requestAccountsBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

function patchRequest(body: unknown) {
  return new Request("http://localhost/api/admin/users/9/status", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/admin/users/[userId]/status", () => {
  it("forwards the exact Django status path and body for a valid id", async () => {
    await PATCH(patchRequest({ is_active: false }), {
      params: Promise.resolve({ userId: "9" }),
    });

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/auth/admin/users/9/status/",
        method: "PATCH",
        body: { is_active: false },
        passthroughErrorStatuses: new Set([400]),
      }),
    );
  });

  it("rejects a non-positive-integer id before calling the backend", async () => {
    const response = await PATCH(patchRequest({ is_active: false }), {
      params: Promise.resolve({ userId: "not-a-number" }),
    });

    expect(response.status).toBe(404);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("preserves the exact status the backend proxy resolves to, including a 404 for an admin target", async () => {
    const notFound = new Response(null, { status: 404 });
    mockRequestBackend.mockResolvedValueOnce(notFound);

    const result = await PATCH(patchRequest({ is_active: false }), {
      params: Promise.resolve({ userId: "1" }),
    });

    expect(result).toBe(notFound);
  });
});
