import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/accounts/backend", () => ({
  requestAccountsBackend: vi.fn(),
}));

import { requestAccountsBackend } from "@/lib/accounts/backend";
import { GET, POST } from "@/app/api/admin/users/route";

const mockRequestBackend = vi.mocked(requestAccountsBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/admin/users", () => {
  it("forwards the Django path unchanged when no filters are present", async () => {
    await GET(new Request("http://localhost/api/admin/users"));

    expect(mockRequestBackend).toHaveBeenCalledTimes(1);
    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/auth/admin/users/",
        method: "GET",
      }),
    );
  });

  it("forwards role/status/search filters", async () => {
    await GET(
      new Request(
        "http://localhost/api/admin/users?role=TEACHER&status=active&search=ann",
      ),
    );

    const [request] = mockRequestBackend.mock.calls[0];
    expect(request.path).toContain("role=TEACHER");
    expect(request.path).toContain("status=active");
    expect(request.path).toContain("search=ann");
  });

  it("returns exactly what the backend proxy resolves to", async () => {
    const sentinel = new Response(JSON.stringify([]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
    mockRequestBackend.mockResolvedValueOnce(sentinel);

    const result = await GET(new Request("http://localhost/api/admin/users"));

    expect(result).toBe(sentinel);
  });
});

describe("POST /api/admin/users", () => {
  function jsonRequest(body: unknown) {
    return new Request("http://localhost/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("forwards the create payload to the Django endpoint", async () => {
    await POST(
      jsonRequest({ username: "new-teacher", role: "TEACHER" }),
    );

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/auth/admin/users/",
        method: "POST",
        body: { username: "new-teacher", role: "TEACHER" },
        passthroughErrorStatuses: new Set([400]),
      }),
    );
  });

  it("passes through a 400 validation error body rather than collapsing it", async () => {
    const validationError = new Response(
      JSON.stringify({ username: ["A user with this username already exists."] }),
      { status: 400 },
    );
    mockRequestBackend.mockResolvedValueOnce(validationError);

    const result = await POST(
      jsonRequest({ username: "dup", role: "TEACHER" }),
    );

    expect(result).toBe(validationError);
  });

  it("rejects Admin-chosen passwords before contacting Django", async () => {
    const response = await POST(jsonRequest({ username: "new", role: "TEACHER", password: "" }));
    expect(response.status).toBe(400);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });
});
