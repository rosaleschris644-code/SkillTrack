import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentPortalBackend: vi.fn(),
}));

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import { GET } from "@/app/api/parent/reportable-results/route";

const mockRequestBackend = vi.mocked(requestParentPortalBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/parent/reportable-results", () => {
  it("forwards the exact Django path", async () => {
    await GET();

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/reportable-results/",
        method: "GET",
      }),
    );
  });
});
